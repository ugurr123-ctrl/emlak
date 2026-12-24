"""Synthetic GPS/map tile tests, no external map requests or production data."""
import os,base64
from playwright.sync_api import sync_playwright
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process'])
    ctx=browser.new_context(viewport={'width':320,'height':680},service_workers='block')
    page=ctx.new_page(); errors=[]; tiles=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok){window.__gpsCalls=(window.__gpsCalls||0)+1;ok({coords:{latitude:40.77,longitude:29.38}});}}});""")
    page.route('https://**/*',lambda r:r.fulfill(status=200,content_type='image/png',body=PNG) if 'tile.openstreetmap.org/' in r.request.url and not tiles.append(r.request.url) else r.abort())
    page.goto(URL)
    page.get_by_text('Atla',exact=True).click()
    page.get_by_role('button',name='Konuma izin ver').click(timeout=20000)
    assert page.evaluate('window.__gpsCalls')==1 and not page.get_by_role('region',name='Konum izni').is_visible()
    page.get_by_text('İlk Portföyü Ekle',exact=True).click()
    page.get_by_role('button',name='İleri',exact=True).click()
    assert page.get_by_test_id('local-map').is_visible()
    assert not tiles,'Unexpected external tiles before opt-in'
    page.get_by_role('button',name='Sokakları göster').click()
    page.locator('img.leaflet-tile-loaded').first.wait_for(timeout=15000)
    assert tiles
    page.get_by_placeholder('40.915, 29.21 veya Google Maps bağlantısı').fill('40.915, 29.21')
    page.get_by_role('button',name='Konumu işaretle').click()
    assert page.get_by_text('Konum işaretlendi.',exact=True).is_visible()
    assert page.get_by_text('(40.91500, 29.21000)',exact=True).is_visible()
    page.get_by_role('button',name='Mevcut GPS Konumu').click()
    assert page.get_by_text('(40.77000, 29.38000)',exact=True).is_visible()
    assert page.evaluate('window.__gpsCalls')==2
    assert page.evaluate("localStorage.getItem('mulkpro.street-map.enabled.v1')")=='yes'
    doc=page.evaluate('({w:document.documentElement.scrollWidth,viewport:innerWidth})');assert doc['w']<=doc['viewport']+1,doc
    assert not errors,errors
    page.screenshot(path='/tmp/mulkpro-map-mobile.png')
    print('PASS first entry GPS consent, no tile requests before consent, tile rendering, coordinate input, GPS marker, 320px layout')
    browser.close()
