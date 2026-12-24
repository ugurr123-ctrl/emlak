"""Two independent Chromium devices in synthetic shared office, never production."""
import os,re,base64
from playwright.sync_api import sync_playwright
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
TOKEN=os.environ['MULKPRO_SETUP_TOKEN'];PASS='qa-browser-password-123';OWNER='browser-owner@example.invalid';STAFF='browser-staff@example.invalid'
NO_BLOB_WRITES="window.__blobWrites=0;const oldPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='mediaBlobs'&&(value.originalBlob instanceof Blob||value.thumbnailBlob instanceof Blob)){window.__blobWrites++;throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');}return oldPut.call(this,value,...rest);};"
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=')
def fill_registration(page,email,code):
    page.goto(URL)
    token_field=page.get_by_label('Kurulum / davet kodu',exact=True);invite_button=page.get_by_role('button',name='Davet koduyla hesap oluştur')
    token_field.or_(invite_button).first.wait_for(timeout=30000)
    if not token_field.is_visible():invite_button.click()
    page.get_by_label('E-posta',exact=True).fill(email);page.get_by_label('Şifre',exact=True).fill(PASS);page.get_by_label('Kurulum / davet kodu',exact=True).fill(code)
    page.get_by_role('button',name='Hesap oluştur',exact=True).click()
def cloud(page,shared=False):
    return page.evaluate('''async shared=>{const r=await (await fetch('/api/cloud/status')).json(),a=r.account;return await(await fetch('/api/cloud/workspace',{headers:{'X-MulkPro-Account':a.id,'X-MulkPro-Workspace':shared?a.offices[0].id:a.id}})).json()}''',shared)
def wait_for(page,predicate,seconds=40):
    for _ in range(seconds):
       if predicate():return
       page.wait_for_timeout(1000)
    raise AssertionError(page.locator('body').inner_text()[:2000])
with sync_playwright() as p:
    launch=dict(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process'])
    a=p.chromium.launch(**launch);actx=a.new_context(viewport={'width':390,'height':844});actx.add_init_script(NO_BLOB_WRITES);pa=actx.new_page();errors=[];pa.on('pageerror',lambda e:errors.append(str(e)));pa.route('https://**/*',lambda r:r.abort());pa.on('dialog',lambda d:d.accept())
    fill_registration(pa,OWNER,TOKEN);pa.get_by_text('Atla',exact=True).click(timeout=25000)
    pa.get_by_text('İlk Portföyü Ekle',exact=True).click();pa.get_by_role('button',name='İleri',exact=True).click()
    pa.get_by_placeholder('İstanbul / Kocaeli').fill('Kocaeli');pa.get_by_placeholder('Darıca / Kadıköy').fill('Darıca')
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_placeholder('Örn: Darıca Bayramoğlu Deniz Manzaralı 3+1 Daire').fill('OFFICE QA PORTFÖY')
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_role('button',name='İleri',exact=True).click()
    pa.locator('input[type=file][accept^="image/*"]').nth(1).set_input_files({'name':'officetest.png','mimeType':'image/png','buffer':PNG});pa.wait_for_timeout(800)
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_placeholder('0',exact=True).fill('4500000')
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_role('button',name='Aktif Portföy Olarak Kaydet',exact=True).click()
    wait_for(pa,lambda:any(r.get('title')=='OFFICE QA PORTFÖY' for r in (cloud(pa).get('workspace') or {}).get('records',{}).get('properties',[])))
    pa.get_by_role('button',name='Ofis / Ekip').click();pa.get_by_label('Çalışan e-postası').fill(STAFF);pa.get_by_role('button',name='Çalışan daveti oluştur').click()
    code=pa.get_by_test_id('office-invite-code').inner_text(timeout=15000).strip();assert re.fullmatch(r'[0-9]{6}',code),code
    assert pa.get_by_role('link',name='E-posta taslağı aç').get_attribute('href').startswith('mailto:')
    panel=pa.get_by_role('dialog',name='Ofis ve ekip yönetimi')
    for width,height in [(320,680),(390,844),(430,932),(1280,800)]:
        pa.set_viewport_size({'width':width,'height':height})
        box=panel.bounding_box(); assert box['x']>=0 and box['x']+box['width']<=width+1 and box['y']>=0 and box['y']+box['height']<=height+1,box
        assert panel.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    pa.set_viewport_size({'width':390,'height':844});pa.get_by_role('button',name='Ofis panelini kapat').click()
    print('PASS owner mobile UI creates property, photo and employee invite',flush=True)
    b=p.chromium.launch(**launch);bctx=b.new_context(viewport={'width':430,'height':932});bctx.add_init_script(NO_BLOB_WRITES);pb=bctx.new_page();pb.on('pageerror',lambda e:errors.append(str(e)));pb.route('https://**/*',lambda r:r.abort());pb.on('dialog',lambda d:d.accept())
    fill_registration(pb,STAFF,code)
    pb.get_by_text('ORTAK OFİS · GÖRÜNTÜLEYİCİ',exact=True).wait_for(timeout=25000);pb.get_by_text('OFFICE QA PORTFÖY',exact=True).wait_for(timeout=20000)
    assert pb.locator('img[src^="blob:"]').count()>0
    assert cloud(pb)['workspace'] is None
    pb.get_by_role('button',name='Ofis / Ekip').click();assert pb.get_by_text('Portföy, müşteri, randevu ve notları inceler.',exact=False).is_visible();assert not pb.get_by_role('button',name='Çalışan daveti oluştur').is_visible()
    pb.get_by_role('button',name='Ofis panelini kapat').click()
    print('PASS viewer sees shared portfolio and photo details with no mutations or admin actions',flush=True)
    pa.get_by_role('button',name='Ofis / Ekip').click()
    pa.get_by_role('button',name=STAFF+' profilini düzenle').click()
    pa.get_by_label(STAFF+' görünen adı',exact=True).fill('QA Danışman')
    pa.get_by_label(STAFF+' fotoğrafı',exact=True).set_input_files({'name':'employee.png','mimeType':'image/png','buffer':PNG})
    pa.get_by_role('button',name='Profili kaydet',exact=True).click()
    pa.get_by_text('Çalışan profili güncellendi.').wait_for(timeout=15000)
    pa.get_by_alt_text('QA Danışman profil fotoğrafı').wait_for(timeout=10000)
    print('PASS owner adds employee display name and actual 256px JPEG avatar',flush=True)
    pa.get_by_label(STAFF+' yetkisi',exact=True).select_option('editor')
    pa.get_by_role('button',name=STAFF+' yetkisini kaydet').click()
    pa.get_by_text('Yetki güncellendi: Düzenleyici.').wait_for(timeout=15000)
    pa.get_by_role('button',name='Ofis panelini kapat').click()
    pb.get_by_role('button',name='Müşteriler',exact=True).wait_for(timeout=30000)
    pb.get_by_role('button',name='Müşteriler',exact=True).click()
    pb.get_by_role('button',name='Yeni Müşteri',exact=True).wait_for(timeout=20000)
    print('PASS owner promotion updates employee UI automatically',flush=True)
    pb.get_by_role('button',name='Müşteriler',exact=True).click();pb.get_by_role('button',name='Yeni Müşteri',exact=True).click();pb.locator('form').last.locator('input[type=text]').first.fill('OFFICE QA CUSTOMER');pb.locator('form').last.get_by_role('button',name='Kaydet',exact=True).click()
    wait_for(pb,lambda:any(r.get('fullName')=='OFFICE QA CUSTOMER' for r in cloud(pb,True)['workspace']['records']['customers']))
    pa.get_by_role('button',name='Müşteriler',exact=True).click();pa.get_by_text('OFFICE QA CUSTOMER',exact=True).wait_for(timeout=40000)
    print('PASS employee edits arrive on administrator mobile',flush=True)
    # Owner can revoke from UI, server rejects before staff's UI polls and returns to isolated area.
    pa.get_by_role('button',name='Ofis / Ekip').click();pa.get_by_label(STAFF+' yetkisi',exact=True).select_option('viewer')
    pa.get_by_role('button',name=STAFF+' yetkisini kaydet').click();pa.get_by_text('Yetki güncellendi: Görüntüleyici.').wait_for(timeout=15000)
    pb.get_by_text('ORTAK OFİS · GÖRÜNTÜLEYİCİ',exact=True).wait_for(timeout=30000)
    pb.get_by_role('button',name=re.compile('^Müşteriler')).click();pb.get_by_text('OFFICE QA CUSTOMER',exact=True).wait_for(timeout=20000)
    assert not pb.get_by_role('button',name='Yeni Müşteri',exact=True).is_visible()
    print('PASS owner downgrade reloads read-only UI, customer remains visible',flush=True)
    pa.get_by_role('button',name='Kaldır',exact=True).click()
    pa.get_by_text('Çalışanın ofis erişimi kaldırıldı.').wait_for(timeout=15000)
    pb.get_by_text('Atla',exact=True).wait_for(timeout=30000);pb.get_by_text('Atla',exact=True).click()
    pb.get_by_role('button',name='Portföyler',exact=True).last.click();assert not pb.get_by_text('OFFICE QA PORTFÖY',exact=True).is_visible()
    assert pb.evaluate("async()=> (await (await fetch('/api/cloud/status')).json()).account.offices.length")==0
    assert not errors,errors
    assert pa.evaluate('window.__blobWrites')==0 and pb.evaluate('window.__blobWrites')==0
    print('PASS administrator revokes, employee returns to separate workspace, no JavaScript errors',flush=True)
    b.close();a.close()
