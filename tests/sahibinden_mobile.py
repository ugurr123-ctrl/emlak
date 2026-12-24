"""Synthetic Sahibinden preparation and clipboard test; never opens or posts to portal."""
import os,base64,zipfile
from playwright.sync_api import sync_playwright
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process'])
    ctx=browser.new_context(viewport={'width':390,'height':844},permissions=['clipboard-read','clipboard-write'],accept_downloads=True)
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('https://**/*',lambda r:r.abort())
    page.goto(URL);page.get_by_text('Atla',exact=True).click();page.get_by_text('İlk Portföyü Ekle',exact=True).click()
    nxt=page.get_by_role('button',name='İleri',exact=True)
    nxt.click();page.get_by_placeholder('İstanbul / Kocaeli').fill('Kocaeli');page.get_by_placeholder('Darıca / Kadıköy').fill('Darıca');page.get_by_placeholder('Bayramoğlu').fill('Bağlarbaşı')
    nxt.click();page.get_by_placeholder('Örn: Darıca Bayramoğlu Deniz Manzaralı 3+1 Daire').fill('SAHIBINDEN QA');page.get_by_role('button',name='2+1',exact=True).click()
    page.locator('input[type=number]').nth(0).fill('100');page.locator('input[type=number]').nth(1).fill('85')
    nxt.click();page.get_by_text('Asansör',exact=True).click();nxt.click()
    page.locator('input[type=file][accept^="image/*"]').nth(1).set_input_files({'name':'test.png','mimeType':'image/png','buffer':PNG})
    page.get_by_text('Toplam 1 Fotoğraf',exact=False).wait_for()
    nxt.click();page.get_by_placeholder('0',exact=True).fill('4250000');nxt.click();nxt.click()
    page.get_by_role('button',name='Aktif Portföy Olarak Kaydet',exact=True).click()
    page.get_by_role('button',name='İlan Oluştur',exact=True).click(timeout=20000)
    page.get_by_role('button',name='Sahibinden hazırlığı',exact=True).click()
    panel=page.get_by_role('region',name='Sahibinden ilan hazırlığı')
    assert 'Darıca Bağlarbaşı 2+1 Satılık Daire' in panel.get_by_label('İlan başlığı').input_value()
    panel.get_by_role('button',name='Fiyat kopyala',exact=True).click();assert page.evaluate('navigator.clipboard.readText()')=='4250000'
    panel.get_by_role('button',name='Başlığı kopyala',exact=True).click();assert 'Darıca' in page.evaluate('navigator.clipboard.readText()')
    panel.get_by_role('button',name='Renkli açıklamayı kopyala',exact=True).click()
    panel.get_by_role('status').wait_for(timeout=15000)
    assert 'GENEL ÖZELLİKLER' in page.evaluate('navigator.clipboard.readText()'),panel.get_by_role('status').inner_text()
    panel.get_by_role('button',name='Tüm dolu alanları kopyala',exact=True).click();assert 'Fiyat: 4250000' in page.evaluate('navigator.clipboard.readText()')
    with page.expect_download() as dl:panel.get_by_role('button',name='Fotoğrafları ZIP indir').click()
    assert len([n for n in zipfile.ZipFile(dl.value.path()).namelist() if not n.endswith('/')])==1
    for w,h in [(320,680),(390,844),(1280,800)]:
        page.set_viewport_size({'width':w,'height':h});box=panel.bounding_box()
        assert box['x']>=0 and box['x']+box['width']<=w+1,box
        assert panel.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    assert not errors,errors
    print('PASS Sahibinden title, price, rich description, copied fields, photo ZIP and mobile/desktop layout',flush=True);browser.close()
