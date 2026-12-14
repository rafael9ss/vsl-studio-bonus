import assert from "node:assert/strict";
import { test } from "node:test";
import { isBuyLink } from "../src/embed/checkout.ts";

const PAGE = "https://www.sualoja.com.br/vsl?utm_source=facebook";

test("links de compra são reconhecidos sem marcação", () => {
  for (const href of [
    "https://pay.hotmart.com/ABC?off=1",
    "https://pay.kiwify.com.br/xyz",
    "https://pay.wiapy.com/abc",
    "https://pay.sualoja.com.br/oferta",
    "https://sualoja.com.br/checkout/123",
    "/comprar",
    "https://plataforma-nova.io/p/123",
  ]) assert.equal(isBuyLink(href, PAGE), true, href);
});

test("o que não é compra fica de fora", () => {
  for (const href of [
    "#oferta",
    "https://www.sualoja.com.br/vsl#comprar",
    "/termos-de-uso",
    "/sobre",
    "https://blog.sualoja.com.br/post",
    "https://instagram.com/sualoja",
    "https://www.facebook.com/x",
    "https://wa.me/5511999999999",
    "https://outro.com/politica-de-privacidade",
    "mailto:oi@sualoja.com.br",
    "javascript:void(0)",
  ]) assert.equal(isBuyLink(href, PAGE), false, href);
});

test("o link cadastrado no editor sempre conta", () => {
  assert.equal(isBuyLink("https://wa.me/5511999999999", PAGE, "https://wa.me/5511888888888"), true);
  assert.equal(isBuyLink("/sobre", PAGE, "https://sualoja.com.br/oferta"), false);
});
