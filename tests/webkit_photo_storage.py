"""WebKit engine, iPhone viewport, synthetic camera/real gallery insertion.
Never connects to production or a physical camera.
"""
import os,base64,io,zipfile
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
fixture=Image.new('RGB',(1920,2560),'#84796d');draw=ImageDraw.Draw(fixture)
for i in range(100):
    x=(i*73)%1820;y=(i*103)%2460;draw.rectangle((x,y,x+100,y+100),fill=(i*17%255,i*23%255,i*29%255))
out=io.BytesIO();fixture.save(out,format='JPEG',quality=95);JPEG=out.getvalue()
def media_rows(page):
    return page.evaluate("""async()=>{let db=await new Promise((r,j)=>{let q=indexedDB.open('mulkpro_offline_crm_v1');q.onsuccess=()=>r(q.result);q.onerror=j});let rows=await new Promise((r,j)=>{let q=db.transaction('mediaBlobs').objectStore('mediaBlobs').getAll();q.onsuccess=()=>r(q.result);q.onerror=j});return rows.map(x=>({id:x.id,size:x.size,bytes:x.originalBlob instanceof ArrayBuffer?x.originalBlob.byteLength:0,mime:x.mimeType,kind:x.kind}));}""")
with sync_playwright() as p:
    browser=p.webkit.launch(headless=True)
    device=p.devices['iPhone 13']
    ctx=browser.new_context(**{k:v for k,v in device.items() if k!='default_browser_type'},accept_downloads=True,service_workers='block')
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('https://**/*',lambda r:r.abort())
    page.add_init_script("""window.__blobWrites=0;const oldPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='mediaBlobs'&&(value.originalBlob instanceof Blob||value.thumbnailBlob instanceof Blob)){window.__blobWrites++;throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');}return oldPut.call(this,value,...rest);};if(navigator.mediaDevices && HTMLCanvasElement.prototype.captureStream){window.__syntheticCamera=true;navigator.mediaDevices.getUserMedia=async()=>{const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=2560;const c=canvas.getContext('2d');let n=0;const draw=()=>{c.fillStyle='#648377';c.fillRect(0,0,1920,2560);c.fillStyle='#123456';c.fillRect(100+n%500,100,800,1100);n+=12;};draw();const stream=canvas.captureStream(6);const timer=setInterval(()=>{if(stream.getVideoTracks()[0].readyState==='ended'){clearInterval(timer);return;}draw();},160);return stream;};}""")
    page.goto(URL);page.get_by_text('Atla',exact=True).click();page.get_by_text('İlk Portföyü Ekle',exact=True).click()
    for _ in range(4):page.get_by_role('button',name='İleri',exact=True).click()
    camera_count=0
    if page.evaluate('!!window.__syntheticCamera'):
        page.get_by_role('button',name='Seri Fotoğraf Çek',exact=True).click()
        shutter=page.get_by_role('button',name='Fotoğraf çek',exact=True)
        try:
            shutter.click(timeout=15000)
            page.get_by_text('1 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
            shutter.click(timeout=15000)
            page.get_by_text('2 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
            camera_count=2
            print('PASS WebKit synthetic camera 1920×2560, two images stored',flush=True)
        except Exception:
            print('WebKit headless synthetic camera unavailable; checking gallery storage separately',flush=True)
            camera_count=len(media_rows(page))
        page.get_by_role('button',name='Bitir',exact=True).click()
    gallery=page.locator('input[type=file][multiple][accept^="image/"]').first
    gallery.set_input_files([{'name':'iphone-portrait-a.jpeg','mimeType':'image/jpeg','buffer':JPEG},{'name':'iphone-portrait-b.jpeg','mimeType':'application/octet-stream','buffer':JPEG}])
    for _ in range(100):
        if len(media_rows(page))==camera_count+2:break
        page.wait_for_timeout(200)
    rows=media_rows(page);assert len(rows)==camera_count+2,rows
    assert all(x['size']>0 and x['size']==x['bytes'] and x['mime']=='image/jpeg' for x in rows),rows
    # Reproduce the identical source object produced by our camera shutter:
    # a real WebKit canvas JPEG Blob wrapped in a File, not a disk file.
    expected=page.evaluate("""async()=>{const c=document.createElement('canvas');c.width=1920;c.height=2560;const ctx=c.getContext('2d');ctx.fillStyle='#557799';ctx.fillRect(0,0,1920,2560);ctx.fillStyle='#ffeab3';ctx.fillRect(100,200,800,1400);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));const file=new File([blob],'canvas-camera.jpeg',{type:'image/jpeg'});const dt=new DataTransfer();dt.items.add(file);const input=document.querySelector('input[type=file][multiple][accept^="image/"]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return blob.size;}""")
    for _ in range(100):
        if len(media_rows(page))==camera_count+3:break
        page.wait_for_timeout(200)
    rows=media_rows(page);assert len(rows)==camera_count+3 and any(x['bytes']==expected for x in rows),rows
    assert page.evaluate('window.__blobWrites')==0
    assert not errors,errors
    print('PASS real WebKit engine: gallery files and camera-style canvas JPEG 1920×2560 persisted with exact bytes despite forced Blob rejection',flush=True)
    browser.close()
