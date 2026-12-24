"""Mobile Chromium test: page zoom guard, responsive input focus and in-app camera zoom."""
import os
from playwright.sync_api import sync_playwright
URL=os.environ.get('MULKPRO_TEST_URL','http://127.0.0.1:3190').rstrip('/')+'/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    for w,h in [(320,640),(390,844),(430,932),(844,390)]:
        ctx=browser.new_context(viewport={'width':w,'height':h},is_mobile=True,has_touch=True,device_scale_factor=2,permissions=['camera'],service_workers='block')
        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('https://**/*',lambda r:r.abort());page.goto(URL)
        page.get_by_text('Atla',exact=True).click();page.get_by_text('İlk Portföyü Ekle',exact=True).click()
        page.get_by_role('button',name='İleri',exact=True).click()
        inp=page.get_by_placeholder('İstanbul / Kocaeli');inp.focus();assert float(inp.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'))>=16
        assert page.evaluate('visualViewport.scale')==1
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        cdp=ctx.new_cdp_session(page)
        cdp.send('Input.synthesizePinchGesture',{'x':w//2,'y':h//2,'scaleFactor':1.5,'relativeSpeed':800,'gestureSourceType':'touch'})
        page.wait_for_timeout(250);assert abs(page.evaluate('visualViewport.scale')-1)<0.02
        assert page.evaluate("!document.dispatchEvent(new Event('gesturestart',{cancelable:true}))")
        assert page.evaluate("document.dispatchEvent(new Event('touchmove',{cancelable:true}))")
        for _ in range(3):page.get_by_role('button',name='İleri',exact=True).click()
        page.get_by_role('button',name='Seri Fotoğraf Çek',exact=True).click();page.get_by_role('button',name='2×',exact=True).click()
        assert page.get_by_role('button',name='2×',exact=True).get_attribute('aria-pressed')=='true'
        assert abs(page.evaluate('visualViewport.scale')-1)<0.02
        page.get_by_role('button',name='Bitir',exact=True).click();assert not errors,errors
        print('PASS',w,h,'pinch scale=1, input >=16px and camera zoom intact')
        ctx.close()
    browser.close()
