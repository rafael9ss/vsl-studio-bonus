import type { ReactNode } from "react";
import type { MiniHook, VslConfig } from "@/shared/config";
import { clock } from "../lib/format";
import { isYoutubeId, typedYoutubeId } from "../lib/youtube";
import { ImageUpload } from "./ImageUpload";
import { Button, Card, CardTitle, Field, Input, Notice, Segmented, Select, TimeInput, Toggle } from "./ui";

export type StepProps = {
  videoId: string;
  name: string;
  config: VslConfig;
  onName: (name: string) => void;
  /** altera campos de uma seção ("cta", "layout"…) */
  set: <K extends keyof VslConfig>(section: K, patch: Partial<VslConfig[K]>) => void;
  setTop: (patch: Partial<VslConfig>) => void;
};

/** Campo numérico que não apaga o zero nem aceita negativo. */
function NumberInput({ value, onChange, min = 0, max }: { value: number; onChange: (value: number) => void; min?: number; max?: number }) {
  return (
    <Input
      type="number"
      min={min}
      max={max}
      value={value}
      onChange={(event) => {
        const number = Number(event.target.value);
        if (Number.isFinite(number)) onChange(Math.max(min, Math.min(number, max ?? Infinity)));
      }}
    />
  );
}

/** Bloco que não é um campo só: fora de <label>, senão o clique abre o upload. */
function Group({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1 text-xs font-medium text-ink-300">{label}</p>
      {children}
      {hint ? <p className="mt-1 text-[11px] text-ink-400">{hint}</p> : null}
    </div>
  );
}

// ------------------------------------------------------------------- vídeo

export function VideoStep({ videoId, name, config, onName, setTop }: StepProps) {
  const badLink = config.youtubeId !== "" && !isYoutubeId(config.youtubeId);

  return (
    <Card>
      <CardTitle hint={`identificador: ${videoId}`}>Vídeo</CardTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" hint="só você vê">
          <Input value={name} onChange={(event) => onName(event.target.value)} />
        </Field>
        <Field
          label="Link do vídeo no YouTube"
          hint={
            badLink
              ? undefined
              : config.durationSeconds > 0
                ? `duração detectada: ${clock(config.durationSeconds)}`
                : "a duração é detectada sozinha"
          }
        >
          <Input
            value={config.youtubeId}
            aria-invalid={badLink}
            placeholder="https://youtu.be/…"
            onChange={(event) => {
              const youtubeId = typedYoutubeId(event.target.value);
              // outro vídeo, outra duração: o preview informa a nova
              setTop(youtubeId === config.youtubeId ? { youtubeId } : { youtubeId, durationSeconds: 0 });
            }}
          />
          {badLink ? <span className="mt-1 block text-[11px] text-bad">Não reconheci um vídeo nesse link.</span> : null}
        </Field>
        <Field label="Momento do pitch" hint="quando você apresenta a oferta; ex.: 12:30. Vira uma marca no gráfico de retenção">
          <TimeInput
            optional
            placeholder="não definido"
            value={config.pitchSecond}
            onChange={(pitchSecond) => setTop({ pitchSecond })}
          />
        </Field>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ início

export function StartStep({ config, set }: StepProps) {
  const { autoplay, resume } = config;

  return (
    <>
      <Card>
        <CardTitle>Como o vídeo começa</CardTitle>
        <div className="space-y-4">
          <div>
            <Segmented
              label="Como o vídeo começa"
              value={autoplay.enabled ? "auto" : "click"}
              onChange={(mode) => set("autoplay", { enabled: mode === "auto" })}
              options={[
                { key: "auto", label: "Toca sozinho, sem som" },
                { key: "click", label: "Espera o clique" },
              ]}
            />
            <p className="mt-2 text-xs leading-relaxed text-ink-400">
              {autoplay.enabled
                ? "O vídeo já aparece em movimento e o visitante toca para ouvir. Os navegadores não permitem começar com som."
                : "O visitante vê a capa e o botão. O vídeo só aparece depois do toque."}
            </p>
          </div>

          <Field label="Botão sobre o vídeo">
            <Select
              value={autoplay.promptMode}
              onChange={(event) => set("autoplay", { promptMode: event.target.value as VslConfig["autoplay"]["promptMode"] })}
            >
              <option value="styled">Texto com ícone</option>
              <option value="youtube">Play vermelho, estilo YouTube</option>
              <option value="custom">Imagem pronta minha</option>
            </Select>
          </Field>

          {autoplay.promptMode === "custom" ? (
            <ImageUpload
              value={autoplay.customPromptUrl}
              onChange={(customPromptUrl) => set("autoplay", { customPromptUrl })}
              folder="autoplay-prompt"
              hint="A imagem ou GIF aparece como foi enviada, sem cor nem borda por cima, e ela inteira vira o botão."
            />
          ) : null}

          {autoplay.promptMode === "styled" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Texto principal">
                  <Input value={autoplay.headline} onChange={(event) => set("autoplay", { headline: event.target.value })} />
                </Field>
                <Field label="Texto menor">
                  <Input value={autoplay.subline} onChange={(event) => set("autoplay", { subline: event.target.value })} />
                </Field>
                <Field label="Cor">
                  <Input type="color" value={autoplay.bgColor} onChange={(event) => set("autoplay", { bgColor: event.target.value })} />
                </Field>
              </div>
              <Group label="Trocar o ícone" hint="vazio usa o alto-falante animado">
                <ImageUpload value={autoplay.iconUrl} onChange={(iconUrl) => set("autoplay", { iconUrl })} folder="autoplay-icon" />
              </Group>
              <Group label="Imagem de fundo atrás do botão" hint="cobre o vídeo até o visitante tocar">
                <ImageUpload value={autoplay.imageUrl} onChange={(imageUrl) => set("autoplay", { imageUrl })} folder="autoplay-background" />
              </Group>
            </>
          ) : null}

          <Field label={`Escurecer o vídeo: ${autoplay.scrimOpacity}%`}>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              className="w-full accent-brand-500"
              value={autoplay.scrimOpacity}
              onChange={(event) => set("autoplay", { scrimOpacity: Number(event.target.value) })}
            />
          </Field>

          <Toggle
            label="Voltar ao começo quando o som for ativado"
            checked={autoplay.restartOnUnmute}
            onChange={(restartOnUnmute) => set("autoplay", { restartOnUnmute })}
          />
          {autoplay.enabled ? (
            <>
              <Toggle
                label="Um toque em qualquer lugar da página ativa o som"
                checked={autoplay.unmuteOnPageInteraction}
                onChange={(unmuteOnPageInteraction) => set("autoplay", { unmuteOnPageInteraction })}
              />
              <Group label="Repetir só um trecho enquanto está sem som" hint="deixe vazio para tocar desde o começo">
                <div className="grid grid-cols-2 gap-3">
                  <TimeInput
                    optional
                    placeholder="início"
                    value={autoplay.backgroundFrom}
                    onChange={(backgroundFrom) => set("autoplay", { backgroundFrom })}
                  />
                  <TimeInput
                    optional
                    placeholder="fim"
                    value={autoplay.backgroundTo}
                    onChange={(backgroundTo) => set("autoplay", { backgroundTo })}
                  />
                </div>
              </Group>
            </>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardTitle>Quem volta à página</CardTitle>
        <div className="space-y-4">
          <Toggle
            label="Oferecer continuar de onde parou"
            checked={resume.enabled}
            onChange={(enabled) => set("resume", { enabled })}
          />
          {resume.enabled ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Pergunta">
                <Input value={resume.headline} onChange={(event) => set("resume", { headline: event.target.value })} />
              </Field>
              <Field label="Só para quem passou de">
                <TimeInput value={resume.minSecond} onChange={(value) => set("resume", { minSecond: value ?? 0 })} />
              </Field>
              <Field label="Botão de continuar">
                <Input value={resume.continueLabel} onChange={(event) => set("resume", { continueLabel: event.target.value })} />
              </Field>
              <Field label="Botão de recomeçar">
                <Input value={resume.restartLabel} onChange={(event) => set("resume", { restartLabel: event.target.value })} />
              </Field>
            </div>
          ) : null}
        </div>
      </Card>
    </>
  );
}

// ------------------------------------------------------------ botão de ação

/** "pay.loja.com/x" viraria um link dentro da sua própria página. */
function completeUrl(value: string): string {
  const url = value.trim();
  return /^[\w-]+(\.[\w-]+)+([/?#:]|$)/.test(url) ? `https://${url}` : url;
}

export function CtaStep({ config, set }: StepProps) {
  const { cta } = config;

  return (
    <Card>
      <CardTitle>Botão de ação</CardTitle>
      <div className="space-y-4">
        <Toggle label="Mostrar um botão no player" checked={cta.enabled} onChange={(enabled) => set("cta", { enabled })} />
        {cta.enabled ? (
          <>
            {!cta.url.trim() ? (
              <Notice tone="warn">Sem um link, o botão aparece mas não leva a lugar nenhum.</Notice>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Texto">
                <Input value={cta.label} onChange={(event) => set("cta", { label: event.target.value })} />
              </Field>
              <Field label="Link do checkout">
                <Input
                  value={cta.url}
                  placeholder="https://…"
                  onChange={(event) => set("cta", { url: event.target.value })}
                  onBlur={(event) => set("cta", { url: completeUrl(event.target.value) })}
                />
              </Field>
              <Field
                label="Aparece em"
                hint={config.pitchSecond !== null ? `seu pitch está em ${clock(config.pitchSecond)}` : "minutos:segundos"}
              >
                <TimeInput value={cta.showAtSecond} onChange={(value) => set("cta", { showAtSecond: value ?? 0 })} />
              </Field>
              <Field label="Posição">
                <Select value={cta.placement} onChange={(event) => set("cta", { placement: event.target.value as "inside" | "below" })}>
                  <option value="below">Abaixo do vídeo</option>
                  <option value="inside">Sobre o vídeo</option>
                </Select>
              </Field>
              <Field label="Cor do botão">
                <Input type="color" value={cta.bgColor} onChange={(event) => set("cta", { bgColor: event.target.value })} />
              </Field>
              <Field label="Cor do texto">
                <Input type="color" value={cta.textColor} onChange={(event) => set("cta", { textColor: event.target.value })} />
              </Field>
            </div>
            <Toggle
              label="Rolar a página até o botão quando ele aparecer"
              checked={cta.scrollIntoView}
              onChange={(scrollIntoView) => set("cta", { scrollIntoView })}
            />
          </>
        ) : (
          <p className="text-xs leading-relaxed text-ink-400">
            Se você já tem botões de compra na sua página, deixe desligado: os cliques neles são contados sozinhos.
          </p>
        )}
      </div>
    </Card>
  );
}

// --------------------------------------------------------------- aparência

export function AppearanceStep({ config, set }: StepProps) {
  const { layout, thumbnail } = config;

  return (
    <>
      <Card>
        <CardTitle>Formato</CardTitle>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Proporção">
              <Select value={layout.aspectRatio} onChange={(event) => set("layout", { aspectRatio: event.target.value })}>
                <option value="9/16">9:16 (vertical)</option>
                <option value="3/4">3:4</option>
                <option value="1/1">1:1 (quadrado)</option>
                <option value="16/9">16:9 (horizontal)</option>
              </Select>
            </Field>
            <Field label="Largura máxima (px)" hint="no celular ocupa a tela toda">
              <NumberInput value={layout.maxWidth} max={1920} onChange={(maxWidth) => set("layout", { maxWidth })} />
            </Field>
            <Field label="Cantos arredondados (px)">
              <NumberInput value={layout.radius} max={80} onChange={(radius) => set("layout", { radius })} />
            </Field>
          </div>
          <Toggle label="Moldura em volta do vídeo" checked={layout.frame} onChange={(frame) => set("layout", { frame })} />
          {layout.frame ? (
            <Field label="Cor da moldura">
              <Input type="color" value={layout.frameColor} onChange={(event) => set("layout", { frameColor: event.target.value })} />
            </Field>
          ) : null}
          <Toggle
            label="Botão de tela cheia"
            checked={layout.fullscreenButton}
            onChange={(fullscreenButton) => set("layout", { fullscreenButton })}
          />
        </div>
      </Card>

      <Card>
        <CardTitle>Capa</CardTitle>
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-ink-400">
            Aparece enquanto o vídeo carrega{config.autoplay.enabled ? "" : " e até o visitante tocar"}. Sem uma capa sua, usamos a
            miniatura do YouTube.
          </p>
          <Toggle label="Usar minha própria capa" checked={thumbnail.enabled} onChange={(enabled) => set("thumbnail", { enabled })} />
          {thumbnail.enabled ? (
            <ImageUpload value={thumbnail.url} onChange={(url) => set("thumbnail", { url })} folder="thumbnail" />
          ) : null}
        </div>
      </Card>
    </>
  );
}

// --------------------------------------------------------- prender atenção

// Cada estilo vira pontos [tempo real -> tempo exibido] recalculados pela
// duração de cada vídeo. early = [fração do tempo real, fração da barra].
const PROGRESS_PRESETS: Array<{ name: string; hint: string; early: Array<[number, number]>; atPitch: number }> = [
  { name: "Normal", hint: "igual ao tempo real", early: [], atPitch: 1 },
  { name: "Moderado", hint: "começa um pouco acelerada", early: [[0.1, 0.25], [0.3, 0.5]], atPitch: 0.8 },
  { name: "Rápido", hint: "35% da barra com 10% do vídeo", early: [[0.1, 0.35], [0.3, 0.6]], atPitch: 0.88 },
  { name: "Turbo", hint: "metade da barra com 12% do vídeo", early: [[0.06, 0.34], [0.12, 0.5]], atPitch: 0.88 },
];

export function RetentionStep({ config, set, setTop }: StepProps) {
  const { progress, durationSeconds, pitchSecond, hooks } = config;

  function applyPreset(preset: (typeof PROGRESS_PRESETS)[number]) {
    if (preset.early.length === 0) return set("progress", { points: [] });
    const pitch = pitchSecond ?? Math.round(durationSeconds * 0.65);
    const early = preset.early
      .map(([real, shown]) => [Math.round(durationSeconds * real), Math.round(durationSeconds * shown)] as [number, number])
      .filter(([real]) => real < pitch);
    set("progress", {
      points: [[0, 0], ...early, [pitch, Math.round(durationSeconds * preset.atPitch)], [durationSeconds, durationSeconds]],
    });
  }

  const updatePoint = (index: number, point: [number, number]) =>
    set("progress", { points: progress.points.map((current, i) => (i === index ? point : current)) });

  return (
    <>
      <Card>
        <CardTitle>Barra de progresso</CardTitle>
        <div className="space-y-4">
          <Toggle label="Mostrar a barra" checked={progress.enabled} onChange={(enabled) => set("progress", { enabled })} />
          {progress.enabled ? (
            <>
              <Group
                label="Velocidade da barra"
                hint={
                  durationSeconds === 0
                    ? "aguardando o preview detectar a duração do vídeo"
                    : "ela corre no começo, para o vídeo parecer curto, e desacelera perto do pitch"
                }
              >
                <div className="flex flex-wrap gap-2">
                  {PROGRESS_PRESETS.map((preset) => (
                    <Button
                      key={preset.name}
                      variant="ghost"
                      title={preset.hint}
                      disabled={durationSeconds === 0 && preset.early.length > 0}
                      onClick={() => applyPreset(preset)}
                    >
                      {preset.name}
                    </Button>
                  ))}
                </div>
              </Group>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Cor">
                  <Input type="color" value={progress.color} onChange={(event) => set("progress", { color: event.target.value })} />
                </Field>
                <Field label="Altura (px)">
                  <NumberInput value={progress.height} min={1} max={40} onChange={(height) => set("progress", { height })} />
                </Field>
              </div>
              <Toggle
                label="Mostrar o tempo ao lado da barra"
                checked={progress.showTimeLabel}
                onChange={(showTimeLabel) => set("progress", { showTimeLabel })}
              />
              <details open={progress.points.length > 0}>
                <summary className="cursor-pointer text-xs text-ink-300 hover:text-ink-100">
                  Ajuste fino: {progress.points.length === 0 ? "tempo real" : `${progress.points.length} pontos`}
                </summary>
                <div className="mt-3 space-y-2">
                  {progress.points.map((point, index) => (
                    <div key={index} className="flex flex-wrap items-center gap-2 text-xs text-ink-400">
                      <span>Aos</span>
                      <span className="w-24">
                        <TimeInput value={point[0]} onChange={(value) => updatePoint(index, [value ?? 0, point[1]])} />
                      </span>
                      <span>a barra mostra</span>
                      <span className="w-24">
                        <TimeInput value={point[1]} onChange={(value) => updatePoint(index, [point[0], value ?? 0])} />
                      </span>
                      <button
                        type="button"
                        className="text-bad hover:underline"
                        onClick={() => set("progress", { points: progress.points.filter((_, i) => i !== index) })}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                  <Button variant="ghost" onClick={() => set("progress", { points: [...progress.points, [0, 0]] })}>
                    Adicionar ponto
                  </Button>
                </div>
              </details>
            </>
          ) : null}
        </div>
      </Card>

      <HooksCard hooks={hooks} onChange={(next) => setTop({ hooks: next })} />
    </>
  );
}

const HOOK_POSITIONS: Array<{ key: MiniHook["position"]; label: string }> = [
  { key: "top-left", label: "Em cima, à esquerda" },
  { key: "top-center", label: "Em cima, no centro" },
  { key: "top-right", label: "Em cima, à direita" },
  { key: "center", label: "No meio" },
  { key: "bottom-left", label: "Embaixo, à esquerda" },
  { key: "bottom-center", label: "Embaixo, no centro" },
  { key: "bottom-right", label: "Embaixo, à direita" },
];

function HooksCard({ hooks, onChange }: { hooks: MiniHook[]; onChange: (hooks: MiniHook[]) => void }) {
  const update = (index: number, patch: Partial<MiniHook>) =>
    onChange(hooks.map((hook, i) => (i === index ? { ...hook, ...patch } : hook)));

  return (
    <Card>
      <CardTitle>Avisos sobre o vídeo</CardTitle>
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-ink-400">
          Uma frase ou imagem que aparece por alguns segundos. Use onde a retenção mais cai: a aba Dados mostra o trecho.
        </p>

        {hooks.map((hook, index) => (
          <div key={hook.id} className="space-y-3 rounded-lg border border-ink-700 p-3">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="De">
                <TimeInput value={hook.from} onChange={(value) => update(index, { from: value ?? 0 })} />
              </Field>
              <Field label="Até">
                <TimeInput value={hook.to} onChange={(value) => update(index, { to: value ?? 0 })} />
              </Field>
              <Field label="Posição">
                <Select value={hook.position} onChange={(event) => update(index, { position: event.target.value as MiniHook["position"] })}>
                  {HOOK_POSITIONS.map((position) => (
                    <option key={position.key} value={position.key}>
                      {position.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tipo">
                <Select value={hook.kind} onChange={(event) => update(index, { kind: event.target.value as MiniHook["kind"] })}>
                  <option value="text">Texto</option>
                  <option value="image">Imagem ou GIF</option>
                </Select>
              </Field>
            </div>
            {hook.to <= hook.from ? <p className="text-[11px] text-bad">O fim precisa ser depois do começo.</p> : null}
            {hook.kind === "image" ? (
              <ImageUpload value={hook.imageUrl} onChange={(imageUrl) => update(index, { imageUrl })} folder="hook" />
            ) : (
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_80px_80px]">
                <Field label="Texto" hint="escreva {mm:ss} para mostrar uma contagem regressiva">
                  <Input value={hook.text} onChange={(event) => update(index, { text: event.target.value })} />
                </Field>
                <Field label="Fundo">
                  <Input type="color" value={hook.bgColor} onChange={(event) => update(index, { bgColor: event.target.value })} />
                </Field>
                <Field label="Letra">
                  <Input type="color" value={hook.textColor} onChange={(event) => update(index, { textColor: event.target.value })} />
                </Field>
              </div>
            )}
            <button type="button" className="text-xs text-bad hover:underline" onClick={() => onChange(hooks.filter((_, i) => i !== index))}>
              Remover aviso
            </button>
          </div>
        ))}

        <Button
          variant="ghost"
          onClick={() =>
            onChange([
              ...hooks,
              {
                id: `hook-${Date.now()}`,
                from: 0,
                to: 10,
                kind: "text",
                text: "Daqui a pouco eu revelo o método completo",
                imageUrl: "",
                position: "bottom-center",
                bgColor: "#111111",
                textColor: "#ffffff",
                fontSize: 14,
                radius: 10,
                maxWidth: 80,
              },
            ])
          }
        >
          Adicionar aviso
        </Button>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ extras

export function ExtrasStep({ config, set }: StepProps) {
  const { captions, pip, guard } = config;

  return (
    <>
      <Card>
        <CardTitle>Legendas</CardTitle>
        <div className="space-y-4">
          <Toggle label="Mostrar legendas" checked={captions.enabled} onChange={(enabled) => set("captions", { enabled })} />
          {captions.enabled ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Endereço do arquivo .vtt" hint="o site que hospeda o arquivo precisa liberar acesso externo (CORS)">
                <Input value={captions.vttUrl} onChange={(event) => set("captions", { vttUrl: event.target.value })} placeholder="https://…" />
              </Field>
              <Field label="Tamanho da letra (px)">
                <NumberInput value={captions.fontSize} min={8} max={60} onChange={(fontSize) => set("captions", { fontSize })} />
              </Field>
            </div>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardTitle>Comportamento</CardTitle>
        <div className="space-y-3">
          <Toggle
            label="Continuar num cantinho quando a pessoa rola a página"
            checked={pip.enabled}
            onChange={(enabled) => set("pip", { enabled })}
          />
          <Toggle
            label="Impedir pausar e abrir no YouTube"
            checked={guard.blockClicks}
            onChange={(blockClicks) => set("guard", { blockClicks })}
          />
          <Toggle
            label="Impedir avançar e pausar pelo teclado"
            checked={guard.blockKeys}
            onChange={(blockKeys) => set("guard", { blockKeys })}
          />
        </div>
      </Card>
    </>
  );
}

// --------------------------------------------------------------- teste A/B

type Variant = VslConfig["abTest"]["variants"][number];

/** O que dá para mudar numa versão sem escrever código. */
const PATCHABLE: Array<{ path: string; label: string; kind: "text" | "time" | "color" | "youtube" | "prompt" }> = [
  { path: "youtubeId", label: "Vídeo do YouTube", kind: "youtube" },
  { path: "autoplay.headline", label: "Texto principal do início", kind: "text" },
  { path: "autoplay.subline", label: "Texto menor do início", kind: "text" },
  { path: "autoplay.promptMode", label: "Estilo do botão de início", kind: "prompt" },
  { path: "autoplay.bgColor", label: "Cor do botão de início", kind: "color" },
  { path: "cta.label", label: "Texto do botão de ação", kind: "text" },
  { path: "cta.showAtSecond", label: "Quando o botão de ação aparece", kind: "time" },
  { path: "cta.bgColor", label: "Cor do botão de ação", kind: "color" },
  { path: "cta.url", label: "Link do checkout", kind: "text" },
];

const readPath = (config: VslConfig, path: string): unknown =>
  path.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], config);

export function AbTestStep({ config, setTop }: StepProps) {
  const { abTest } = config;
  const setVariants = (variants: Variant[]) => setTop({ abTest: { ...abTest, variants } });
  const update = (index: number, patch: Partial<Variant>) =>
    setVariants(abTest.variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)));

  const valid = abTest.variants.filter((variant) => variant.key.trim() && variant.weight > 0);
  const total = valid.reduce((sum, variant) => sum + variant.weight, 0);
  const names = abTest.variants.map((variant) => variant.key.trim());

  return (
    <Card>
      <CardTitle>Teste A/B</CardTitle>
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-ink-400">
          Cada visitante recebe uma versão e continua nela quando volta. Compare o resultado na aba Dados, em “De onde vêm”, opção
          Variante A/B.
        </p>
        <Toggle
          label="Teste ligado"
          checked={abTest.enabled}
          onChange={(enabled) =>
            setTop({
              abTest: {
                enabled,
                variants: abTest.variants.length
                  ? abTest.variants
                  : [
                      { key: "A", weight: 50, patch: {} },
                      { key: "B", weight: 50, patch: {} },
                    ],
              },
            })
          }
        />

        {abTest.enabled && valid.length < 2 ? (
          <Notice tone="warn">Um teste precisa de pelo menos duas versões com nome e peso maior que zero.</Notice>
        ) : null}
        {new Set(names).size !== names.length ? (
          <Notice tone="warn">Há versões com o mesmo nome. Os dados delas apareceriam somados.</Notice>
        ) : null}

        {abTest.variants.map((variant, index) => {
          const used = Object.keys(variant.patch);
          const free = PATCHABLE.filter((item) => !used.includes(item.path));
          const setPatch = (path: string, value: unknown) => update(index, { patch: { ...variant.patch, [path]: value } });

          return (
            <div key={index} className="space-y-3 rounded-lg border border-ink-700 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome da versão">
                  <Input value={variant.key} maxLength={40} onChange={(event) => update(index, { key: event.target.value })} />
                </Field>
                <Field
                  label="Peso"
                  hint={total > 0 && variant.weight > 0 ? `recebe ${Math.round((variant.weight / total) * 100)}% dos visitantes` : "não recebe visitantes"}
                >
                  <NumberInput value={variant.weight} max={1000} onChange={(weight) => update(index, { weight })} />
                </Field>
              </div>

              {used.length === 0 ? <p className="text-xs text-ink-400">Igual ao vídeo original.</p> : null}
              {used.map((path) => (
                <div key={path} className="grid items-center gap-2 sm:grid-cols-[180px_minmax(0,1fr)_auto]">
                  <span className="text-xs text-ink-300">{PATCHABLE.find((item) => item.path === path)?.label ?? path}</span>
                  <PatchInput path={path} value={variant.patch[path]} onChange={(value) => setPatch(path, value)} />
                  <button
                    type="button"
                    className="text-left text-xs text-bad hover:underline"
                    onClick={() => {
                      const { [path]: _removed, ...rest } = variant.patch;
                      update(index, { patch: rest });
                    }}
                  >
                    Remover
                  </button>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3">
                {free.length > 0 ? (
                  <Select
                    aria-label="O que muda nesta versão"
                    className="w-auto py-1.5 text-xs"
                    value=""
                    onChange={(event) => event.target.value && setPatch(event.target.value, readPath(config, event.target.value))}
                  >
                    <option value="">Mudar algo nesta versão…</option>
                    {free.map((item) => (
                      <option key={item.path} value={item.path}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  className="text-xs text-bad hover:underline"
                  onClick={() => setVariants(abTest.variants.filter((_, i) => i !== index))}
                >
                  Remover versão
                </button>
              </div>
            </div>
          );
        })}

        <Button
          variant="ghost"
          onClick={() => {
            const letter = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((l) => !names.includes(l)) ?? `v${names.length + 1}`;
            setVariants([...abTest.variants, { key: letter, weight: 50, patch: {} }]);
          }}
        >
          Adicionar versão
        </Button>
      </div>
    </Card>
  );
}

function PatchInput({ path, value, onChange }: { path: string; value: unknown; onChange: (value: unknown) => void }) {
  const kind = PATCHABLE.find((item) => item.path === path)?.kind;

  if (kind === "time") return <TimeInput value={Number(value) || 0} onChange={(seconds) => onChange(seconds ?? 0)} />;
  if (kind === "color") return <Input type="color" value={String(value)} onChange={(event) => onChange(event.target.value)} />;
  if (kind === "youtube") {
    const id = String(value ?? "");
    return (
      <Input
        value={id}
        aria-invalid={!isYoutubeId(id)}
        className={isYoutubeId(id) ? undefined : "border-bad"}
        placeholder="https://youtu.be/…"
        onChange={(event) => onChange(typedYoutubeId(event.target.value))}
      />
    );
  }
  if (kind === "prompt") {
    return (
      <Select value={String(value)} onChange={(event) => onChange(event.target.value)}>
        <option value="styled">Texto com ícone</option>
        <option value="youtube">Play vermelho, estilo YouTube</option>
        <option value="custom">Imagem pronta minha</option>
      </Select>
    );
  }
  if (kind === "text" || typeof value === "string") {
    return <Input value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} />;
  }
  // mudança criada à mão numa versão antiga do painel: mostra, sem arriscar editar
  return <code className="truncate text-xs text-ink-400">{JSON.stringify(value)}</code>;
}
