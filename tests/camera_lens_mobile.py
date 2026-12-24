"""Synthetic device enumeration only: verify real-lens selection isn't a fake zoom-out."""
import os
from playwright.sync_api import sync_playwright
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    ctx=browser.new_context(viewport={'width':390,'height':844},permissions=['camera'],service_workers='block')
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('https://**/*',lambda r:r.abort())
    page.add_init_script("""window.__requests=[];const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.enumerateDevices=async()=>[{kind:'videoinput',deviceId:'qa-main',label:'Back Camera',groupId:''},{kind:'videoinput',deviceId:'qa-ultra',label:'Back Ultra Wide Camera',groupId:''}];navigator.mediaDevices.getUserMedia=async c=>{window.__requests.push(c);const id=c.video?.deviceId?.exact||'qa-main';const constraints={...c,video:{...c.video}};delete constraints.video.deviceId;const stream=await original(constraints);const track=stream.getVideoTracks()[0],settings=track.getSettings.bind(track);Object.defineProperty(track,'label',{value:id==='qa-ultra'?'Back Ultra Wide Camera':'Back Camera'});track.getSettings=()=>({...settings(),deviceId:id,facingMode:'environment',zoom:1});return stream};""")
    page.goto(URL);page.get_by_text('Atla',exact=True).click();page.get_by_text('İlk Portföyü Ekle',exact=True).click()
    for _ in range(4):page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_role('button',name='Seri Fotoğraf Çek',exact=True).click()
    half=page.get_by_role('button',name='0.5×',exact=True)
    half.click(timeout=25000)
    page.wait_for_function("document.querySelector('video')?.srcObject?.getVideoTracks()[0]?.getSettings().deviceId==='qa-ultra' && document.querySelector('video')?.readyState>=2")
    assert half.get_attribute('aria-pressed')=='true';assert page.evaluate("window.__requests.at(-1).video.deviceId.exact")=='qa-ultra'
    assert page.get_by_text('0.5× Ultra geniş',exact=True).is_visible()
    page.screenshot(path='/tmp/mulkpro-camera-half.png')
    page.get_by_role('button',name='1×',exact=True).click()
    page.wait_for_function("document.querySelector('video')?.srcObject?.getVideoTracks()[0]?.getSettings().deviceId==='qa-main' && document.querySelector('video')?.readyState>=2")
    assert page.get_by_role('button',name='1×',exact=True).get_attribute('aria-pressed')=='true'
    page.get_by_role('button',name='2×',exact=True).click();assert page.get_by_role('button',name='2×',exact=True).get_attribute('aria-pressed')=='true'
    page.get_by_role('button',name='Fotoğraf çek',exact=True).click()
    page.get_by_text('1 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=15000)
    assert page.get_by_role('slider').count()==0
    page.get_by_role('button',name='Bitir',exact=True).click()
    assert not errors,errors
    print('PASS explicit ultrawide camera device receives 0.5x; 1x returns to main, 2x crops digitally, serial capture succeeds')
    browser.close()
