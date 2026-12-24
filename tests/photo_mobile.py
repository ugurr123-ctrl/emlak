"""Synthetic Chromium camera / property photo workflow; do not run against production."""
import os,zipfile,io
from playwright.sync_api import sync_playwright
URL=os.environ.get('MULKPRO_TEST_URL','http://127.0.0.1:3195/')
assert URL.startswith('http://127.0.0.1:')
def db_rows(page,store):
    return page.evaluate("""async name=>{const db=await new Promise((r,j)=>{const q=indexedDB.open('mulkpro_offline_crm_v1');q.onsuccess=()=>r(q.result);q.onerror=j});return await new Promise((r,j)=>{const q=db.transaction(name).objectStore(name).getAll();q.onsuccess=()=>r(q.result.map(x=>({...x,originalBlob:x.originalBlob?{size:x.originalBlob instanceof Blob?x.originalBlob.size:x.originalBlob.byteLength}:undefined})));q.onerror=j})}""",store)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    context=browser.new_context(viewport={'width':int(os.environ.get('MULKPRO_TEST_WIDTH','390')),'height':844},accept_downloads=True,permissions=['camera'])
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('https://**/*',lambda r:r.abort())
    # Simulate the native bridge only during the gallery segment. This tests
    # the actual UI and JS bridge contract, not Apple's Photos implementation.
    page.add_init_script("""window.__galleryCalls=[];window.__galleryGranted=false;window.__galleryFailAt=-1;window.Capacitor={PluginHeaders:[{name:'MulkProGallery',methods:[{name:'authorize',rtype:'promise'},{name:'savePhoto',rtype:'promise'}]}],nativePromise:async(name,method,args)=>{if(name!=='MulkProGallery')throw Error('Unexpected plugin');if(method==='authorize')return {granted:window.__galleryGranted};window.__galleryCalls.push(args.dataBase64);if(window.__galleryCalls.length===window.__galleryFailAt)throw Error('Mock Photos failure');return {saved:true};}};""")
    page.goto(URL);page.get_by_text('Atla',exact=True).click()
    page.get_by_text('İlk Portföyü Ekle',exact=True).click()
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_placeholder('İstanbul / Kocaeli').fill('Kocaeli')
    page.get_by_placeholder('Darıca / Kadıköy').fill('Darıca')
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_placeholder('Örn: Darıca Bayramoğlu Deniz Manzaralı 3+1 Daire').fill('KAMERA QA PORTFÖY')
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_role('button',name='Seri Fotoğraf Çek',exact=True).click()
    for i in range(1,4):
        page.get_by_role('button',name='Fotoğraf çek',exact=True).click()
        page.get_by_text(f'{i} fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    assert page.get_by_role('dialog',name='Seri fotoğraf çekimi').is_visible()
    assert page.locator('video').evaluate('(v)=>v.srcObject.getTracks()[0].readyState')=='live'
    page.screenshot(path='/tmp/mulkpro-camera-qa.png')
    page.evaluate("window.__testTrack=document.querySelector('video').srcObject.getTracks()[0]")
    page.get_by_role('button',name='Bitir',exact=True).click()
    assert page.evaluate("window.__testTrack.readyState")=='ended'
    assert len(db_rows(page,'mediaBlobs'))==3
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_placeholder('0',exact=True).fill('4500000')
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_role('button',name='Aktif Portföy Olarak Kaydet',exact=True).click()
    page.get_by_text('KAMERA QA PORTFÖY',exact=True).first.wait_for(timeout=10000)
    rec=db_rows(page,'properties')[0];assert len(rec['photoRooms'][0]['mediaIds'])==3
    original_cover=rec['coverMediaId']
    print('PASS one camera stream, 3 captures, camera stopped, original assets saved',flush=True)
    page.get_by_role('button',name='Fotoğraflar (3)',exact=True).click()
    with page.expect_download() as dl:
        page.get_by_role('button',name='Tümünü İndir (ZIP)',exact=True).click()
    zip_bytes=open(dl.value.path(),'rb').read()
    names=[n for n in zipfile.ZipFile(io.BytesIO(zip_bytes)).namelist() if not n.endswith('/')]
    assert len(names)==3,names
    assert page.get_by_role('button',name='Tümünü Galeriye Kaydet',exact=True).count()==0
    page.evaluate("""window.webkit={messageHandlers:{bridge:{}}}""")
    page.get_by_role('button',name='Fotoğraf Seç',exact=True).click()
    page.get_by_role('button',name='Vazgeç',exact=True).click()
    page.get_by_role('button',name='Tümünü Galeriye Kaydet',exact=True).click()
    page.get_by_text('Fotoğraflara ekleme izni verilmedi.',exact=False).wait_for(timeout=10000)
    assert page.evaluate('window.__galleryCalls.length')==0
    page.evaluate('window.__galleryGranted=true;window.__galleryFailAt=2')
    page.get_by_role('button',name='Tümünü Galeriye Kaydet',exact=True).click()
    page.get_by_role('button',name='Seçilenleri Galeriye Kaydet (1)',exact=True).wait_for(timeout=10000)
    assert page.evaluate('window.__galleryCalls.length')==3
    page.get_by_role('button',name='Seçilenleri Galeriye Kaydet (1)',exact=True).click()
    page.get_by_text('1 fotoğraf telefon galerisine kaydedildi.',exact=True).wait_for(timeout=10000)
    assert page.evaluate('window.__galleryCalls.length')==4
    assert page.evaluate('window.__galleryCalls[1]===window.__galleryCalls[3]')
    assert len(db_rows(page,'mediaBlobs'))==3
    page.screenshot(path='/tmp/mulkpro-gallery-qa.png')
    page.evaluate('delete window.webkit')
    page.get_by_role('button',name='Vazgeç',exact=True).click()
    print('PASS gallery UI: web hides native button, add-only permission denial, all save, partial failure selected, retry, unchanged CRM assets (native mock)',flush=True)
    page.get_by_role('button',name='Fotoğraf Seç',exact=True).click()
    page.locator('button[aria-pressed=false][aria-label$="fotoğrafı seç"]').first.click()
    page.locator('button[aria-pressed=false][aria-label$="fotoğrafı seç"]').first.click()
    page.screenshot(path='/tmp/mulkpro-photo-select-qa.png')
    with page.expect_download() as dl:
        page.get_by_role('button',name='Seçilenleri İndir (2)',exact=True).click()
    names=[n for n in zipfile.ZipFile(dl.value.path()).namelist() if not n.endswith('/')]
    assert len(names)==2,names
    page.get_by_role('button',name='Sil (2)',exact=True).click()
    page.get_by_role('alertdialog').get_by_role('button',name='Vazgeç',exact=True).click()
    assert len(db_rows(page,'mediaBlobs'))==3
    page.get_by_role('button',name='Sil (2)',exact=True).click()
    page.get_by_role('button',name='Fotoğrafları Sil',exact=True).click()
    page.get_by_role('button',name='Fotoğraflar (1)',exact=True).wait_for(timeout=15000)
    rec=db_rows(page,'properties')[0];assert len(rec['photoRooms'][0]['mediaIds'])==1 and rec['coverMediaId']!=original_cover
    assert len(db_rows(page,'mediaBlobs'))==1
    page.get_by_role('button',name='Fotoğraf Ekle',exact=True).click()
    page.get_by_role('button',name='Seri Fotoğraf Çek',exact=True).click()
    page.get_by_role('button',name='Fotoğraf çek',exact=True).click()
    page.get_by_text('1 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    page.get_by_role('button',name='Bitir',exact=True).click()
    page.get_by_role('button',name='Fotoğrafları Kaydet',exact=True).click()
    page.get_by_role('button',name='Fotoğraflar (2)',exact=True).wait_for(timeout=15000)
    rec=db_rows(page,'properties')[0];assert rec['pricing']['listingPrice']==4500000
    assert len(rec['photoRooms'][0]['mediaIds'])==2
    # Existing photo deletion is staged. Cancelling must retain the original
    # file and remove unsaved captures without changing the property.
    page.get_by_role('button',name='Fotoğraf Ekle',exact=True).click()
    for name in ['Seri Fotoğraf Çek','Galeriden Toplu Seç','Fotoğrafları Kaydet']:
        button=page.get_by_role('button',name=name,exact=True)
        box=button.bounding_box();assert box and box['x']>=0 and box['x']+box['width']<=page.viewport_size['width']+1 and box['height']>=44,(name,box)
    assert page.get_by_role('button',name='İleri',exact=True).count()==0
    page.get_by_role('button',name='Fotoğrafı kaldır',exact=True).first.click()
    assert len(db_rows(page,'mediaBlobs'))==2
    page.get_by_role('button',name='Seri Fotoğraf Çek',exact=True).click()
    page.get_by_role('button',name='Fotoğraf çek',exact=True).click()
    page.get_by_text('1 fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    page.get_by_role('button',name='Bitir',exact=True).click()
    assert len(db_rows(page,'mediaBlobs'))==3
    page.once('dialog',lambda dialog:dialog.accept())
    page.get_by_role('button',name='Vazgeç',exact=True).click()
    page.get_by_role('button',name='Fotoğraflar (2)',exact=True).wait_for(timeout=10000)
    assert len(db_rows(page,'mediaBlobs'))==2
    assert db_rows(page,'properties')[0]['coverMediaId']==rec['coverMediaId']
    print('PASS dedicated photo editor cancel keeps prior files/cover and removes unsaved capture',flush=True)
    page.reload();page.wait_for_timeout(500)
    assert len(db_rows(page,'mediaBlobs'))==2
    assert not errors,errors
    print('PASS 3-photo ZIP, selected 2-photo ZIP, cancel, delete 2, cover reassigned, direct photo edit, reload persistence',flush=True)
    page.get_by_role('button',name='Hızlı Ekle',exact=True).click()
    page.get_by_text('Hızlı Portföy',exact=True).click()
    page.get_by_role('button',name='Seri Çekim',exact=True).click()
    for i in range(1,3):
        page.get_by_role('button',name='Fotoğraf çek',exact=True).click()
        page.get_by_text(f'{i} fotoğraf kaydedildi · Seri çekim',exact=True).wait_for(timeout=20000)
    page.get_by_role('button',name='Bitir',exact=True).click()
    assert page.get_by_text('2 Fotoğraf (+)',exact=True).is_visible()
    assert len(db_rows(page,'mediaBlobs'))==4
    assert not errors,errors
    print('PASS quick entry serial camera, two captures preserved',flush=True)
    browser.close()
