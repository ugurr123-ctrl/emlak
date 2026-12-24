"""Actual headless WebKit with iPhone settings; physical iOS keyboard/pinch remain device QA."""
import os
from playwright.sync_api import sync_playwright
URL=os.environ.get('MULKPRO_TEST_URL','http://127.0.0.1:3190').rstrip('/')+'/'
with sync_playwright() as p:
    browser=p.webkit.launch()
    for w,h in [(390,844),(320,640),(844,390)]:
        options={**p.devices['iPhone 13'],'viewport':{'width':w,'height':h},'service_workers':'block'}
        ctx=browser.new_context(**options);page=ctx.new_page();page.route('https://**/*',lambda r:r.abort());page.goto(URL)
        page.get_by_text('Atla',exact=True).click();page.get_by_text('İlk Portföyü Ekle',exact=True).click();page.get_by_role('button',name='İleri',exact=True).click()
        inp=page.get_by_placeholder('İstanbul / Kocaeli');inp.focus();assert float(inp.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'))>=16
        assert abs(page.evaluate('visualViewport.scale')-1)<0.02
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert page.evaluate("!document.dispatchEvent(new Event('gesturestart',{cancelable:true}))")
        assert page.evaluate("!document.dispatchEvent(new Event('gesturechange',{cancelable:true}))")
        assert page.evaluate("document.dispatchEvent(new Event('touchmove',{cancelable:true}))")
        inp.fill('Darıca');assert inp.input_value()=='Darıca'
        print('PASS WebKit',w,h,'input font/scale, page-scale gesture blocked, entry still works')
        ctx.close()
    browser.close()
