"""Synthetic camera QA: no physical camera, no network uploads, no production data."""
import os,base64,math
from playwright.sync_api import sync_playwright
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=')
def rows(page):
    return page.evaluate("""async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open('mulkpro_offline_crm_v1');q.onsuccess=()=>r(q.result);q.onerror=j});const data=await new Promise((r,j)=>{const q=db.transaction('mediaBlobs').objectStore('mediaBlobs').getAll();q.onsuccess=()=>r(q.result);q.onerror=j});return await Promise.all(data.map(async v=>{let w=0,h=0;try{const im=await createImageBitmap(v.originalBlob instanceof Blob?v.originalBlob:new Blob([v.originalBlob],{type:v.mimeType}));w=im.width;h=im.height;im.close();}catch{}return {id:v.id,w,h,mime:v.mimeType,size:v.size,created:v.createdAt}}))}""")
def wait_count(page,n):
    for _ in range(50):
        if len(rows(page))==n:return
        page.wait_for_timeout(200)
    raise AssertionError(rows(page))
def button(page,name):
    return page.get_by_role('button',name=name,exact=True)
def contained(page,element):
    box=element.bounding_box();size=page.viewport_size
    assert box and box['x']>=-1 and box['y']>=-1 and box['x']+box['width']<=size['width']+1 and box['y']+box['height']<=size['height']+1,(box,size)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    ctx=browser.new_context(viewport={'width':390,'height':844},permissions=['camera'],service_workers='block')
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('https://**/*',lambda r:r.abort())
    page.add_init_script("""window.__blobWrites=0;const realPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='mediaBlobs'&&(value.originalBlob instanceof Blob||value.thumbnailBlob instanceof Blob)){window.__blobWrites++;throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');}return realPut.call(this,value,...rest);};window.__cameraRequests=[];window.__failCamera=false;const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async c=>{window.__cameraRequests.push(c);if(window.__failCamera)throw new DOMException('test denied','NotAllowedError');return original(c);};""")
    page.goto(URL);page.get_by_text('Atla',exact=True).click()
    page.get_by_text('İlk Portföyü Ekle',exact=True).click()
    for _ in range(4):button(page,'İleri').click()
    button(page,'Tek Fotoğraf Çek').click();page.get_by_role('dialog',name='Tekli fotoğraf çekimi').wait_for()
    button(page,'Fotoğraf çek').click(timeout=25000);page.get_by_role('dialog',name='Tekli fotoğraf çekimi').wait_for(state='hidden',timeout=25000)
    wait_count(page,1)
    print('PASS single camera opens, saves and closes after one shot',flush=True)
    button(page,'Seri Fotoğraf Çek').click();shutter=button(page,'Fotoğraf çek');shutter.wait_for()
    page.wait_for_function("document.querySelector('video')?.readyState>=2")
    assert button(page,'0.5×').is_disabled()
    page.evaluate("window.__priorTrack=document.querySelector('video').srcObject.getVideoTracks()[0]")
    button(page,'Ön arka kamerayı değiştir').click()
    page.wait_for_function("window.__cameraRequests.length>=3 && document.querySelector('video')?.readyState>=2")
    assert page.evaluate("window.__priorTrack.readyState")== 'ended'
    assert page.evaluate("window.__cameraRequests.at(-1).video.facingMode.ideal")=='user'
    button(page,'2×').click()
    assert button(page,'2×').get_attribute('aria-pressed')=='true'
    assert page.get_by_role('slider',name='Yakınlaştırma').count()==0
    page.get_by_role('combobox',name='Fotoğraf oranı').select_option('4:3')
    button(page,'Fotoğrafı 90 derece döndür').click()
    for width,height in [(320,680),(390,844),(844,390),(568,320)]:
        page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(250)
        contained(page,shutter);contained(page,button(page,'Bitir'));contained(page,button(page,'Kamerayı kapat'))
        if width>height:page.screenshot(path=f'/tmp/mulkpro-camera-landscape-{width}.png')
    shutter.click();page.get_by_text('1 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    r=max(rows(page),key=lambda v:v['created']);assert abs(r['w']/r['h']-4/3)<0.03 and r['w']>0,r
    page.get_by_role('combobox',name='Fotoğraf oranı').select_option('3:4')
    shutter.click();page.get_by_text('2 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    r=max(rows(page),key=lambda v:v['created']);assert abs(r['w']/r['h']-3/4)<0.03,r
    page.set_viewport_size({'width':390,'height':844});page.evaluate("window.__hiddenTrack=document.querySelector('video').srcObject.getVideoTracks()[0]; Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));")
    page.get_by_text('Kamera duraklatıldı.',exact=False).wait_for(timeout=10000);assert page.evaluate('window.__hiddenTrack.readyState')=='ended'
    page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:false});")
    button(page,'Yeniden aç').click();page.wait_for_function("document.querySelector('video')?.readyState>=2")
    shutter.click();page.get_by_text('3 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    button(page,'Bitir').click();wait_count(page,4)
    print('PASS continuous capture, camera switch, zoom, rotated 4:3/3:4 files, four responsive viewports and camera pause/restart',flush=True)
    page.evaluate('window.__failCamera=true')
    button(page,'Tek Fotoğraf Çek').click();page.get_by_text('Kamera izni kapalı.',exact=False).wait_for(timeout=15000)
    with page.expect_file_chooser() as chooser:
        button(page,'Cihaz kamerası / dosya seç').click()
    chooser.value.set_files({'name':'camera-fallback.png','mimeType':'application/octet-stream','buffer':PNG})
    wait_count(page,5)
    with page.expect_file_chooser() as chooser:
        button(page,'Galeriden Toplu Seç').click()
    chooser.value.set_files([{'name':'valid1.png','mimeType':'image/png','buffer':PNG},{'name':'bad.txt','mimeType':'text/plain','buffer':b'test'},{'name':'valid2.png','mimeType':'application/octet-stream','buffer':PNG}])
    wait_count(page,7)
    page.get_by_text('2 fotoğraf kaydedildi, 1 eklenemedi.',exact=False).wait_for(timeout=15000)
    assert all(v['mime'].startswith('image/') for v in rows(page))
    assert not errors,errors
    assert page.evaluate('window.__blobWrites')==0
    print('PASS permission denial, native capture chooser fallback, mixed gallery files, MIME recovery and partial failure preserves good files',flush=True)
    browser.close()
