#!/usr/bin/env python3
"""End-to-end Playwright test running the full 2-account mission lifecycle."""

import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
PROOF_IMG = ROOT / "assets" / "bg-missao-2.webp"


def main():
    DOCS.mkdir(parents=True, exist_ok=True)
    assert PROOF_IMG.exists(), f"Imagem de exemplo ausente: {PROOF_IMG}"
    proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", "8770", "--bind", "127.0.0.1"],
        cwd=str(ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        time.sleep(0.8)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 390, "height": 844})

            # Tab 1: Clara (Ela)
            ela = ctx.new_page()
            ela_errs = []
            ela.on("pageerror", lambda e: ela_errs.append(str(e)))
            ela.goto("http://127.0.0.1:8770/", wait_until="networkidle", timeout=20000)
            ela.locator('input[name="localRole"][value="ela"]').check(force=True)
            ela.fill("#localNameInput", "Clara")
            ela.locator("#localAuthForm button[type=submit]").click()
            ela.wait_for_selector("#appScreen:not([hidden])")

            # Tab 2: Lucas (Ele)
            ele = ctx.new_page()
            ele_errs = []
            ele.on("pageerror", lambda e: ele_errs.append(str(e)))
            ele.goto("http://127.0.0.1:8770/", wait_until="networkidle", timeout=20000)
            ele.locator("label.role-opt", has_text="Ele").click()
            ele.fill("#localNameInput", "Lucas")
            ele.locator("#localAuthForm button[type=submit]").click()
            ele.wait_for_selector("#appScreen:not([hidden])")

            # 1. Clara creates mission + screenshot of Nova screen
            ela.locator('.nav-btn[data-tab="new"]').click()
            ela.wait_for_timeout(200)
            ela.fill("#mTitle", "Trazer sorvete de pistache")
            ela.fill("#mDetails", "Passa na sorveteria da esquina na volta para casa.")
            ela.fill("#mDueDate", "2026-12-31")
            ela.screenshot(path=str(DOCS / "preview-criar.png"), full_page=False)
            ela.locator("#newMissionForm button[type=submit]").click()
            ela.wait_for_timeout(500)

            # 2. Lucas receives impact overlay with exact phrase!
            ele.wait_for_selector("#impactOverlay:not([hidden])", timeout=5000)
            phrase = ele.locator("#impactPhrase").text_content()
            title_imp = ele.locator("#impactTitle").text_content()
            assert "Clara vai gostar se você fizer isso" in phrase, f"Frase inesperada: {phrase}"
            print("STEP 2 OK — Impact overlay phrase:", phrase, "| title:", title_imp)
            ele.wait_for_timeout(420)
            ele.screenshot(path=str(DOCS / "preview-impacto.png"), full_page=False)

            # 3. Lucas accepts mission + screenshot of Ativas screen showing hero strip & dossier
            ele.locator("#btnImpactAccept").click()
            ele.wait_for_timeout(450)
            assert "Aceita" in ele.locator("#activeList").text_content()
            ele.screenshot(path=str(DOCS / "preview-ativas.png"), full_page=False)
            print("STEP 3 OK — Lucas aceitou a missão")

            # 4. Lucas uploads example proof photo (assets/bg-missao-2.webp) and marks complete
            ele.locator('[data-act="open-proof"]').click()
            ele.wait_for_selector("#proofModal:not([hidden])")
            ele.set_input_files("#proofFile", str(PROOF_IMG))
            ele.fill("#proofNote", "Já deixei no freezer!")
            ele.wait_for_timeout(250)
            ele.locator("#btnSubmitProof").click()
            ele.wait_for_timeout(600)
            print("STEP 4 OK — Lucas enviou foto de prova")

            # 5. Clara sees proof photo and confirms mission
            ela.wait_for_selector('#activeList img[alt="Foto de prova"]', timeout=5000)
            img_ok = ela.evaluate("() => { const i = document.querySelector('#activeList img'); return i && i.complete && i.naturalWidth > 0; }")
            assert img_ok, "Foto de prova não carregou para Clara!"
            ela.locator('[data-act="confirm"]').click()
            ela.wait_for_selector("#completeOverlay:not([hidden])", timeout=5000)
            ela.wait_for_timeout(420)
            ela.screenshot(path=str(DOCS / "preview-cumprida.png"), full_page=False)
            print("STEP 5 OK — Clara viu a foto e confirmou MISSÃO CUMPRIDA")

            # 6. Check history on both accounts
            ela.locator("#btnCompleteOk").click()
            ela.wait_for_timeout(350)
            assert "Trazer sorvete de pistache" in ela.locator("#historyList").text_content()
            hist_img_ok = ela.evaluate("() => { const i = document.querySelector('#historyList img'); return i && i.complete && i.naturalWidth > 0; }")
            assert hist_img_ok, "Foto não apareceu no histórico!"
            ela.screenshot(path=str(DOCS / "preview-historico.png"), full_page=False)

            ele.locator("#btnCompleteOk").click()
            ele.wait_for_timeout(250)
            assert "Trazer sorvete de pistache" in ele.locator("#historyList").text_content()
            print("STEP 6 OK — Histórico sincronizado em ambas as contas com foto")

            # 7. Overflow checks across 320px, 390px, and 1440px
            for vw, vh in [(320, 568), (390, 844), (1440, 900)]:
                ela.set_viewport_size({"width": vw, "height": vh})
                ela.wait_for_timeout(150)
                sw, iw = ela.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
                assert sw <= iw, f"Overflow em {vw}x{vh}: scrollWidth={sw} > innerWidth={iw}"
                print(f"OVERFLOW OK {vw}x{vh}: {sw}/{iw}")

            assert not ela_errs and not ele_errs, f"Erros JS: ela={ela_errs} ele={ele_errs}"
            print("ALL 2-ACCOUNT E2E TESTS PASSED!")
            browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=5)


if __name__ == "__main__":
    main()
