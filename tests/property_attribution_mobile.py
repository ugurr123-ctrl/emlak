"""Two synthetic mobile sessions create and filter actual portfolios by creator."""
import os
from playwright.sync_api import sync_playwright
URL=os.environ['MULKPRO_TEST_URL'].rstrip('/')+'/'
TOKEN=os.environ['MULKPRO_SETUP_TOKEN'];PASS='qa-attribute-password-123';OWNER='owner-ui@example.invalid';STAFF='staff-ui@example.invalid'
def register(page,email,code):
    page.goto(URL);field=page.get_by_label('Kurulum / davet kodu',exact=True);invite=page.get_by_role('button',name='Davet koduyla hesap oluştur');field.or_(invite).first.wait_for(timeout=25000)
    if not field.is_visible():invite.click()
    page.get_by_label('E-posta',exact=True).fill(email);page.get_by_label('Şifre',exact=True).fill(PASS);field.fill(code);page.get_by_role('button',name='Hesap oluştur',exact=True).click()
def create(page,title):
    page.get_by_text('Atla',exact=True).wait_for(timeout=1500) if page.get_by_text('Atla',exact=True).is_visible() else None
    if page.get_by_text('Atla',exact=True).is_visible():page.get_by_text('Atla',exact=True).click()
    # Navigate through portfolio page so the same wizard works for an already-populated office.
    page.get_by_role('button',name='Portföyler',exact=True).last.click(timeout=25000)
    page.get_by_role('button',name='Yeni Portföy',exact=True).click(timeout=15000)
    page.get_by_role('button',name='İleri',exact=True).click();page.get_by_placeholder('İstanbul / Kocaeli').fill('Kocaeli');page.get_by_placeholder('Darıca / Kadıköy').fill('Darıca')
    page.get_by_role('button',name='İleri',exact=True).click();page.get_by_placeholder('Örn: Darıca Bayramoğlu Deniz Manzaralı 3+1 Daire').fill(title)
    for _ in range(3):page.get_by_role('button',name='İleri',exact=True).click()
    page.get_by_placeholder('0',exact=True).fill('4500000');page.get_by_role('button',name='İleri',exact=True).click();page.get_by_role('button',name='İleri',exact=True).click();page.get_by_role('button',name='Aktif Portföy Olarak Kaydet',exact=True).click()
def wait_cloud(page,title,email):
    for _ in range(45):
        ok=page.evaluate('''async ([title,email])=>{const a=(await (await fetch('/api/cloud/status')).json()).account;if(!a)return false;const id=a.offices?.[0]?.id||a.id;const w=await (await fetch('/api/cloud/workspace',{headers:{'X-MulkPro-Account':a.id,'X-MulkPro-Workspace':id}})).json();return !!w.workspace?.records?.properties?.some(p=>p.title===title&&p.createdByEmail===email)}''',[title,email])
        if ok:return
        page.wait_for_timeout(1000)
    raise AssertionError('Attribution not synced '+page.locator('body').inner_text()[:2000])
with sync_playwright() as p:
    launch={'executable_path':os.environ.get('CHROMIUM_PATH','/tmp/chromium'),'args':['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process']}
    oa=p.chromium.launch(**launch);a=oa.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True);pa=a.new_page();errors=[];pa.on('pageerror',lambda e:errors.append(str(e)));pa.route('https://**/*',lambda r:r.abort());pa.on('dialog',lambda d:d.accept())
    register(pa,OWNER,TOKEN);pa.get_by_text('Atla',exact=True).click(timeout=25000);create(pa,'OWNER ATTR TEST');wait_cloud(pa,'OWNER ATTR TEST',OWNER)
    invite=pa.evaluate('''async email=>{const a=(await (await fetch('/api/cloud/status')).json()).account;const r=await fetch('/api/cloud/office/invite',{method:'POST',headers:{'Content-Type':'application/json','X-MulkPro-Account':a.id,'X-MulkPro-Workspace':a.id},body:JSON.stringify({email,role:'editor'})});return await r.json()}''',STAFF);assert invite.get('token'),invite
    sb=p.chromium.launch(**launch);b=sb.new_context(viewport={'width':430,'height':932},has_touch=True,is_mobile=True);pb=b.new_page();pb.on('pageerror',lambda e:errors.append(str(e)));pb.route('https://**/*',lambda r:r.abort());pb.on('dialog',lambda d:d.accept())
    register(pb,STAFF,invite['token']);create(pb,'STAFF ATTR TEST');wait_cloud(pb,'STAFF ATTR TEST',STAFF)
    pa.get_by_role('button',name='Portföyler',exact=True).last.click();pa.get_by_text('STAFF ATTR TEST',exact=True).wait_for(timeout=40000)
    filt=pa.get_by_label('Portföyü ekleyen çalışan');filt.select_option(label=f'{STAFF} (1)');assert pa.get_by_text('STAFF ATTR TEST',exact=True).is_visible();assert not pa.get_by_text('OWNER ATTR TEST',exact=True).is_visible()
    assert pa.get_by_text(f'Ekleyen: {STAFF}',exact=True).is_visible();pa.get_by_text('STAFF ATTR TEST',exact=True).click();assert pa.get_by_text(f'Ekleyen: {STAFF}',exact=True).is_visible()
    assert not errors,errors
    print('PASS owner and employee create real portfolio; owner filters by employee; detail attribution displayed')
    sb.close();oa.close()
