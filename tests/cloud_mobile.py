import os, time, base64
from playwright.sync_api import sync_playwright
URL=os.environ.get('MULKPRO_TEST_URL','http://127.0.0.1:3196/')
TOKEN=os.environ['MULKPRO_SETUP_TOKEN'];EMAIL='qa-browser@example.invalid';PASSWORD='qa-browser-password-123'
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=')
def login_form(page,register):
    page.goto(URL)
    page.get_by_label('E-posta',exact=True).fill(EMAIL)
    page.get_by_label('Şifre',exact=True).fill(PASSWORD)
    if register:page.get_by_label('Kurulum / davet kodu',exact=True).fill(TOKEN)
    page.get_by_role('button',name='Hesap oluştur' if register else 'Giriş yap',exact=True).click()
    page.get_by_text('Atla',exact=True).click(timeout=25000)
def version(page):
    return page.evaluate("async()=> (await (await fetch('/api/cloud/workspace/version')).json()).version")
def cloud(page):
    return page.evaluate("async()=>await (await fetch('/api/cloud/workspace')).json()")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process'])
    a=browser.new_context(viewport={'width':390,'height':844},geolocation={'latitude':40.77,'longitude':29.38},permissions=['geolocation']);pa=a.new_page()
    errors=[];pa.on('pageerror',lambda e:errors.append(str(e)));pa.route('https://**/*',lambda r:r.abort())
    login_form(pa,True)
    pa.get_by_text('İlk Portföyü Ekle',exact=True).click()
    pa.get_by_role('button',name='İleri',exact=True).click()
    pa.get_by_placeholder('İstanbul / Kocaeli').fill('Kocaeli');pa.get_by_placeholder('Darıca / Kadıköy').fill('Darıca')
    pa.get_by_role('button',name='İleri',exact=True).click()
    pa.get_by_placeholder('Örn: Darıca Bayramoğlu Deniz Manzaralı 3+1 Daire').fill('CLOUD QA PORTFÖY')
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_role('button',name='İleri',exact=True).click()
    pa.locator('input[type=file][accept^="image/*"]').nth(1).set_input_files({'name':'cloudtest.png','mimeType':'image/png','buffer':PNG});pa.wait_for_timeout(800)
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_placeholder('0',exact=True).fill('4500000')
    pa.get_by_role('button',name='İleri',exact=True).click();pa.get_by_role('button',name='İleri',exact=True).click()
    pa.get_by_role('button',name='Aktif Portföy Olarak Kaydet',exact=True).click()
    for _ in range(35):
        snap=cloud(pa)
        if snap.get('workspace') and any(r.get('title')=='CLOUD QA PORTFÖY' for r in snap['workspace']['records']['properties']):break
        pa.wait_for_timeout(1000)
    else:raise AssertionError(f'Cloud upload not completed: {pa.locator("body").inner_text()[:500]}')
    assert len(snap['workspace']['records']['mediaBlobs'])==1
    print('PASS UI create account and upload property+photo')
    # Separate browser context: no shared cookies or local DB.
    browser2=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process']); b=browser2.new_context(viewport={'width':430,'height':932});pb=b.new_page();pb.on('pageerror',lambda e:errors.append(str(e)));pb.route('https://**/*',lambda r:r.abort())
    login_form(pb,False)
    pb.get_by_role('button',name='Portföyler',exact=True).last.click()
    assert pb.get_by_text('CLOUD QA PORTFÖY',exact=True).is_visible(timeout=15000)
    assert pb.locator('img[src^="blob:"]').count()>0
    print('PASS second device receives real photo and property')
    pb.get_by_role('button',name='Müşteriler',exact=True).click();pb.get_by_role('button',name='Yeni Müşteri',exact=True).click()
    pb.locator('form').last.locator('input[type=text]').first.fill('CLOUD QA MÜŞTERİ')
    pb.locator('form').last.get_by_role('button',name='Kaydet',exact=True).click()
    for _ in range(35):
        snap=cloud(pb)
        if any(r.get('fullName')=='CLOUD QA MÜŞTERİ' for r in snap['workspace']['records']['customers']):break
        pb.wait_for_timeout(1000)
    else:raise AssertionError('Second device upload failed')
    pa.get_by_role('button',name='Müşteriler',exact=True).click()
    pa.get_by_text('CLOUD QA MÜŞTERİ',exact=True).wait_for(timeout=35000)
    print('PASS first device automatically gets customer from second')
    assert not errors,errors
    print('PASS no page errors')
    browser2.close();browser.close()
