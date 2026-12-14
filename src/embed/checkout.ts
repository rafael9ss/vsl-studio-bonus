/**
 * Reconhece sozinho o link que leva à compra, para ninguém precisar marcar
 * botão por botão. Conta: link de checkout conhecido, endereço com cara de
 * checkout, ou qualquer saída para outro site que não seja rede social,
 * suporte ou página legal.
 */

const CHECKOUT_WORD = /(^|[./_-])(checkout|pay|pagamento|pagar|comprar|compra|buy|order|cart|carrinho)([./_-]|$)/i;
const NOT_A_SALE =
  /(^|\.)(facebook|instagram|youtube|tiktok|twitter|x|linkedin|pinterest|threads|google|apple|wikipedia|reclameaqui|whatsapp|telegram)\.(com|com\.br|net|org)$|(^|\.)(youtu\.be|wa\.me|t\.me|fb\.com)$|\.gov(\.\w+)?$/i;
const LEGAL = /privac|termos|terms|politica|policy|reembolso|refund|disclaimer|contato|contact|suporte|support/i;

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

export function isBuyLink(href: string, pageUrl: string, ctaUrl = ""): boolean {
  let url: URL;
  let page: URL;
  try {
    page = new URL(pageUrl);
    url = new URL(href, page);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  // âncora da própria página ("#oferta") só rola a tela
  if (url.origin === page.origin && url.pathname === page.pathname) return false;

  const host = bare(url.hostname);
  try {
    if (ctaUrl && bare(new URL(ctaUrl, page).hostname) === host && host !== bare(page.hostname)) return true;
  } catch {
    /* link do editor incompleto: segue pelas outras regras */
  }
  if (LEGAL.test(url.pathname) || NOT_A_SALE.test(host)) return false;
  if (CHECKOUT_WORD.test(host) || CHECKOUT_WORD.test(url.pathname)) return true;

  const here = bare(page.hostname);
  return host !== here && !host.endsWith(`.${here}`) && !here.endsWith(`.${host}`);
}
