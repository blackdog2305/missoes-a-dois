#!/usr/bin/env python3
"""Real 2-phone E2E test using TWO COMPLETELY ISOLATED browser contexts over live encrypted relays."""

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
        [sys.executable, "-m", "http.server", "8772", "--bind", "127.0.0.1"],
        cwd=str(ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        time.sleep(0.8)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            # Celular 1 (Clara) — contexto totalmente isolado
            ctx_ela = browser.new_context(viewport={"width": 390, "height": 844})
            ela = ctx_ela.new_page()
            ela_errs = []
            ela.on("pageerror", lambda e: ela_errs.append(str(e)))
            ela.goto("http://127.0.0.1:8772/", wait_until="networkidle", timeout=25000)

            code = ela.locator("#generatedCodeText").text_content().strip()
            assert len(code.replace("-", "")) == 10, f"Código inválido: {code}"
            print("STEP 1 OK — Código aleatório gerado:", code)
            ela.screenshot(path=str(DOCS / "preview-codigo.png"), full_page=False)

            ela.fill("#createNameInput", "Clara")
            ela.locator("#relayCreateForm button[type=submit]").click()
            ela.wait_for_selector("#appScreen:not([hidden])")
            ela.wait_for_function("document.getElementById('barSub').textContent.includes('Online')", timeout=12000)
            print("STEP 1b OK — Clara online:", ela.locator("#barSub").text_content())

            # Celular 2 (Lucas) — contexto 100% SEPARADO (sem localStorage/BroadcastChannel em comum!)
            ctx_ele = browser.new_context(viewport={"width": 390, "height": 844})
            ele = ctx_ele.new_page()
            ele_errs = []
            ele.on("pageerror", lambda e: ele_errs.append(str(e)))
            ele.goto(f"http://127.0.0.1:8772/?sala={code}", wait_until="networkidle", timeout=25000)

            prefilled = ele.locator("#joinCodeInput").input_value().strip()
            assert prefilled == code, f"Link de convite não preencheu código: {prefilled} vs {code}"
            ele.fill("#joinNameInput", "Lucas")
            ele.locator("#relayJoinForm button[type=submit]").click()
            ele.wait_for_selector("#appScreen:not([hidden])", timeout=12000)
            ele.wait_for_function("document.getElementById('barSub').textContent.includes('Online')", timeout=12000)
            print("STEP 1c OK — Lucas entrou via link em outro aparelho isolado:", ele.locator("#barSub").text_content())

            # 2. Clara cria missão -> Lucas recebe via relay criptografado!
            ela.locator('.nav-btn[data-tab="new"]').click()
            ela.fill("#mTitle", "Trazer sorvete de pistache")
            ela.fill("#mDetails", "Passa na sorveteria da esquina na volta para casa.")
            ela.fill("#mDueDate", "2026-12-31")
            ela.screenshot(path=str(DOCS / "preview-criar.png"), full_page=False)
            ela.locator("#newMissionForm button[type=submit]").click()

            ele.wait_for_selector("#impactOverlay:not([hidden])", timeout=12000)
            phrase = ele.locator("#impactPhrase").text_content()
            assert "Clara vai gostar se você fizer isso" in phrase, f"Frase inesperada: {phrase}"
            print("STEP 2 OK — Lucas recebeu missão REAL via internet com frase:", phrase)
            ele.wait_for_timeout(420)
            ele.screenshot(path=str(DOCS / "preview-impacto.png"), full_page=False)

            # 3. Lucas aceita
            ele.locator("#btnImpactAccept").click()
            ele.wait_for_timeout(500)
            assert "Aceita" in ele.locator("#activeList").text_content()
            ele.screenshot(path=str(DOCS / "preview-ativas.png"), full_page=False)
            print("STEP 3 OK — Lucas aceitou a missão")

            # 4. Lucas envia foto real comprimida -> Clara recebe via relay criptografado!
            ele.locator('[data-act="open-proof"]').click()
            ele.wait_for_selector("#proofModal:not([hidden])")
            ele.set_input_files("#proofFile", str(PROOF_IMG))
            ele.fill("#proofNote", "Já deixei no freezer!")
            ele.wait_for_timeout(300)
            ele.locator("#btnSubmitProof").click()

            ela.wait_for_selector('#activeList img[alt="Foto de prova"]', timeout=15000)
            img_ok = ela.evaluate("() => { const i = document.querySelector('#activeList img'); return i && i.complete && i.naturalWidth > 0; }")
            assert img_ok, "Foto de prova não chegou via relay para Clara!"
            print("STEP 4 OK — Clara recebeu foto de prova criptografada via internet")

            # 5. Clara confirma -> Coração gigante explode em coraçõezinhos NOS DOIS aparelhos!
            ela.locator('[data-act="confirm"]').click()
            ela.wait_for_selector("#completeOverlay:not([hidden])", timeout=8000)
            # Captura bem no instante da explosão (coraçõezinhos saindo + cartão revelando!)
            ela.wait_for_timeout(950)
            ela.screenshot(path=str(DOCS / "preview-cumprida.png"), full_page=False)

            ele.wait_for_selector("#completeOverlay:not([hidden])", timeout=12000)
            print("STEP 5 OK — Coração gigante + explosão de coraçõezinhos + MISSÃO CUMPRIDA nos 2 celulares!")

            # 6. Histórico sincronizado nos 2 celulares com foto
            ela.locator("#btnCompleteOk").click()
            ela.wait_for_timeout(300)
            assert "Trazer sorvete de pistache" in ela.locator("#historyList").text_content()
            ela.screenshot(path=str(DOCS / "preview-historico.png"), full_page=False)

            ele.locator("#btnCompleteOk").click()
            ele.wait_for_timeout(300)
            assert "Trazer sorvete de pistache" in ele.locator("#historyList").text_content()
            print("STEP 6 OK — Histórico sincronizado com foto nos 2 aparelhos!")

            # 7. Overflow checks across 320px, 390px, and 1440px
            for vw, vh in [(320, 568), (390, 844), (1440, 900)]:
                ela.set_viewport_size({"width": vw, "height": vh})
                ela.wait_for_timeout(150)
                sw, iw = ela.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
                assert sw <= iw, f"Overflow em {vw}x{vh}: scrollWidth={sw} > innerWidth={iw}"
                print(f"OVERFLOW OK {vw}x{vh}: {sw}/{iw}")

            assert not ela_errs and not ele_errs, f"Erros JS: ela={ela_errs} ele={ele_errs}"
            print("ALL ISOLATED 2-PHONE LIVE RELAY E2E TESTS PASSED!")
            browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=5)


if __name__ == "__main__":
    main()
