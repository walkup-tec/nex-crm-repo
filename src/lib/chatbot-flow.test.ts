import assert from "node:assert/strict";
import { chooseFlow,
  autoFlowChannelConflict, flowConnectionIds, flowMatchesConnection, flowsForConnection,
  inboundFlowRun, clientFlowVariableTokens, cloneFlowSelection, crmSaveField, fillFlowVariables, flowDropPosition, flowMedia, flowMediaLabel, flowMenuButtonText,
  flowMenuOptions, insertFlowVariable, businessHours, manualFlowNotice, outsideBusinessHours, previewFlowTurns, startInboundFlow, stepFlow, waitMilliseconds, waitSetting, type FlowGraph, type SavedFlow } from "./chatbot-flow";
import { applyMask, documentDigits, rgDigits } from "./masks";

const graph: FlowGraph = {
  nodes: [
    { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
    { id: "m", label: "Enviar mensagem", kind: "Ação", content: "Olá" },
    { id: "q", label: "Fazer pergunta", kind: "Ação", content: "Qual seu nome?" },
    { id: "n", label: "Salvar resposta no CRM", kind: "Ação", content: "" },
    { id: "e", label: "Encerrar fluxo", kind: "Ação", content: "" },
  ],
  edges: [
    { source: "t", target: "m" },
    { source: "m", target: "q" },
    { source: "q", target: "n" },
    { source: "n", target: "e" },
  ],
};
const flow: SavedFlow = { id: "flow", name: "Boas-vindas", graph };

const noon = Date.parse("2026-10-15T15:00:00.000Z");
const night = Date.parse("2026-10-16T00:00:00.000Z");
assert.equal(outsideBusinessHours(noon), false);
assert.equal(outsideBusinessHours(night), true);
assert.equal(outsideBusinessHours(Date.parse("2026-10-17T15:00:00.000Z")), true);
const saturdayOpen = businessHours({
  timeZone: "America/Sao_Paulo",
  days: [
    { open: true, start: "09:00", end: "18:00" },
    { open: true, start: "09:00", end: "18:00" },
    { open: true, start: "09:00", end: "18:00" },
    { open: true, start: "09:00", end: "18:00" },
    { open: true, start: "09:00", end: "18:00" },
    { open: true, start: "10:00", end: "14:00" },
    { open: false, start: "09:00", end: "18:00" },
  ],
});
assert.equal(outsideBusinessHours(Date.parse("2026-10-17T15:00:00.000Z"), saturdayOpen), false);
assert.equal(outsideBusinessHours(Date.parse("2026-10-17T18:00:00.000Z"), saturdayOpen), true);
const fridayUntilMidnight = businessHours({
  timeZone: "America/Sao_Paulo",
  days: [0, 1, 2, 3, 4, 5, 6].map((index) => ({ open: index < 5, start: "09:00", end: index === 4 ? "00:00" : "18:00" })),
});
assert.equal(outsideBusinessHours(Date.parse("2026-10-16T23:14:00.000Z"), fridayUntilMidnight), false);
assert.equal(outsideBusinessHours(Date.parse("2026-10-16T11:00:00.000Z"), fridayUntilMidnight), true);
assert.equal(outsideBusinessHours(Date.parse("2026-10-17T02:59:00.000Z"), fridayUntilMidnight), false);

const started = stepFlow(flow, null, { text: "oi", at: noon, outsideHours: false });
assert.deepEqual(started.actions.map((item) => item.type), ["send", "send"]);
assert.equal(started.run?.status, "waiting");

const answered = stepFlow(flow, started.run, { text: "Marcelo", at: noon + 1000, outsideHours: false });
assert.equal(crmSaveField(""), "note");
assert.equal(crmSaveField("name"), "name");
assert.equal(crmSaveField("phone"), "phone");
assert.equal(crmSaveField("document"), "document");
assert.equal(crmSaveField("rg"), "rg");
assert.equal(crmSaveField("deal"), "note");
assert.equal(crmSaveField("outro"), "note");
assert.equal(applyMask("doc", "12345678901"), "123.456.789-01");
assert.equal(applyMask("doc", "12345678000199"), "12.345.678/0001-99");
assert.equal(applyMask("phone", "11999998888"), "(11) 99999-8888");
assert.equal(applyMask("rg", "123456789"), "12.345.678-9");
assert.equal(applyMask("rg", "12345678x"), "12.345.678-X");
assert.equal(documentDigits("123.456.789-01"), "12345678901");
assert.equal(documentDigits("123"), "");
assert.equal(rgDigits("12.345.678-9"), "123456789");
assert.equal(rgDigits("12.345.678-X"), "12345678X");
assert.equal(rgDigits("123"), "");
assert.deepEqual(clientFlowVariableTokens({ document: false, rg: true }), ["Nome", "WhatsApp", "RG"]);
assert.equal(insertFlowVariable("Olá", "Nome"), "Olá {{Nome}}");
assert.equal(fillFlowVariables("Olá {{Nome}}, seu WhatsApp é {{whatsapp}}.", { Nome: "Ana", WhatsApp: "(11) 99999-8888" }), "Olá Ana, seu WhatsApp é (11) 99999-8888.");
assert.equal(fillFlowVariables("Documento {{CPF/CNPJ}}", { Nome: "Ana" }), "Documento {{CPF/CNPJ}}");
assert.deepEqual(answered.actions, [
  { type: "save", field: "note", text: "Marcelo" },
  { type: "pause" },
]);
assert.equal(answered.run?.status, "done");
const namedGraph: FlowGraph = {
  nodes: [
    { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
    { id: "q", label: "Fazer pergunta", kind: "Ação", content: "Qual seu nome?" },
    { id: "n", label: "Salvar resposta no CRM", kind: "Ação", content: "name" },
  ],
  edges: [
    { source: "t", target: "q" },
    { source: "q", target: "n" },
  ],
};
const asked = stepFlow({ id: "nome", name: "Nome", graph: namedGraph }, null, { text: "oi", at: noon, outsideHours: false });
const savedName = stepFlow({ id: "nome", name: "Nome", graph: namedGraph }, asked.run, { text: "Marina", at: noon + 1000, outsideHours: false });
assert.deepEqual(savedName.actions[0], { type: "save", field: "name", text: "Marina" });
const askedKnownName = stepFlow({ id: "nome", name: "Nome", graph: namedGraph }, null, { text: "Marcelo Mozart", at: noon, outsideHours: false });
assert.equal(askedKnownName.run?.status, "waiting");
assert.equal(askedKnownName.actions.some((action) => action.type === "save"), false);
const keptWaiting = stepFlow({ id: "nome", name: "Nome", graph: namedGraph }, askedKnownName.run, { text: "", at: noon + 500, outsideHours: false });
assert.equal(keptWaiting.run?.status, "waiting");
assert.equal(keptWaiting.actions.length, 0);
const answeredKnown = stepFlow({ id: "nome", name: "Nome", graph: namedGraph }, askedKnownName.run, { text: "Ana", at: noon + 1000, outsideHours: false });
assert.deepEqual(answeredKnown.actions[0], { type: "save", field: "name", text: "Ana" });

const again = stepFlow(flow, answered.run, { text: "de novo", at: noon + 2000, outsideHours: false });
assert.deepEqual(again.actions, []);
assert.equal(chooseFlow([flow], { text: "de novo", outsideHours: false, run: answered.run })?.id, "flow");
assert.equal(inboundFlowRun(answered.run, false), null);
assert.equal(inboundFlowRun({ flowId: "flow", nodeId: "q", status: "waiting", waitUntil: 0, lastAnswer: "" }, true)?.status, "waiting");
assert.equal(inboundFlowRun({ flowId: "flow", nodeId: "q", status: "done", waitUntil: 0, lastAnswer: "" }, true), null);
assert.equal(chooseFlow([flow], { text: "oi", outsideHours: false, run: { flowId: "antigo", nodeId: "x", status: "waiting", waitUntil: 0, lastAnswer: "" } })?.id, "flow");
const restarted = stepFlow(flow, null, { text: "de novo", at: noon + 2000, outsideHours: false });
assert.equal(chooseFlow([flow], { text: "de novo", outsideHours: false, run: null })?.id, "flow");
assert.equal(restarted.actions[0]?.type, "send");

const keyword: SavedFlow = {
  id: "key",
  name: "Preço",
  graph: {
    nodes: [
      { id: "k", label: "Palavra-chave", kind: "Gatilho", content: "preço, valor" },
      { id: "s", label: "Enviar mensagem", kind: "Ação", content: "Nosso plano começa em R$ 99." },
    ],
    edges: [{ source: "k", target: "s" }],
  },
};
assert.equal(chooseFlow([flow, keyword], { text: "preço", outsideHours: false, run: null })?.id, "key");
assert.equal(chooseFlow([flow, keyword], { text: "qual o preço?", outsideHours: false, run: null })?.id, "flow");
const manual: SavedFlow = { ...keyword, id: "manual", name: "Envio", launch: "manual" };
assert.equal(chooseFlow([manual], { text: "preço", outsideHours: false, run: null }), null);
assert.equal(chooseFlow([manual], { text: "", outsideHours: false, run: null, manualFlowId: "manual" })?.id, "manual");
assert.equal(chooseFlow([manual], { text: "ok", outsideHours: false, run: { flowId: "manual", nodeId: "s", status: "waiting", waitUntil: 0, lastAnswer: "" } })?.id, "manual");
const queued = previewFlowTurns({ nodes: [{ id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" }, { id: "q", label: "Encaminhar à fila", kind: "Ação", content: "" }], edges: [{ source: "t", target: "q" }] }, ["oi"], false, noon);
assert.equal(
  queued.turns.find((turn) => turn.from === "bot")?.text,
  "Vou te encaminhar para um atendente. Em instantes alguém te responde.",
);
assert.equal(
  queued.turns.some((turn) => turn.from === "bot" && turn.text.includes("fila de atendimento")),
  true,
);
const priced = stepFlow(keyword, null, { text: "preço", at: noon, outsideHours: false });
assert.equal(priced.actions[0]?.type, "send");
const pricedPartial = stepFlow(keyword, null, { text: "qual o preço?", at: noon, outsideHours: false });
assert.equal(pricedPartial.actions.length, 0);

const hoursFlow: SavedFlow = {
  id: "hours",
  name: "Expediente",
  graph: {
    nodes: [
      { id: "h", label: "Fora do expediente", kind: "Gatilho", content: "" },
      { id: "yes", label: "Enviar mensagem", kind: "Ação", content: "Estamos fechados." },
      { id: "no", label: "Enviar mensagem", kind: "Ação", content: "Estamos abertos." },
    ],
    edges: [
      { source: "h", target: "yes", sourceHandle: "sim" },
      { source: "h", target: "no", sourceHandle: "nao" },
    ],
  },
};
assert.equal(chooseFlow([flow, hoursFlow], { text: "oi", outsideHours: true, run: null })?.id, "flow");
const closedPath = stepFlow(hoursFlow, null, { text: "oi", at: night, outsideHours: true });
assert.equal(closedPath.actions[0]?.type === "send" ? closedPath.actions[0].text : "", "Estamos fechados.");
const openPath = stepFlow(hoursFlow, null, { text: "oi", at: noon, outsideHours: false });
assert.equal(openPath.actions[0]?.type === "send" ? openPath.actions[0].text : "", "Estamos abertos.");
const openUntagged = stepFlow(
  {
    ...hoursFlow,
    graph: {
      ...hoursFlow.graph,
      edges: [
        { source: "h", target: "yes", sourceHandle: "sim" },
        { source: "h", target: "no" },
      ],
    },
  },
  null,
  { text: "oi", at: noon, outsideHours: false },
);
assert.equal(openUntagged.actions[0]?.type === "send" ? openUntagged.actions[0].text : "", "Estamos abertos.");
const closedOnly = stepFlow(
  {
    ...hoursFlow,
    graph: { ...hoursFlow.graph, edges: [{ source: "h", target: "yes", sourceHandle: "sim" }] },
  },
  null,
  { text: "oi", at: noon, outsideHours: false },
);
assert.equal(closedOnly.actions.length, 0);
const closedPreview = previewFlowTurns(hoursFlow.graph, ["oi"], true, night);
assert.equal(closedPreview.turns.find((turn) => turn.from === "bot")?.text, "Estamos fechados.");
const openPreview = previewFlowTurns(hoursFlow.graph, ["oi"], false, noon);
assert.equal(openPreview.turns.find((turn) => turn.from === "bot")?.text, "Estamos abertos.");
assert.equal(openPreview.finished, true);

const photo = { kind: "image" as const, name: "foto.jpg", mime: "image/jpeg", path: "11111111-1111-4111-8111-111111111111/flows/22222222-2222-4222-8222-222222222222.jpg" };
const mediaFlow: SavedFlow = {
  id: "midia",
  name: "Mídia",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      { id: "s", label: "Enviar mensagem", kind: "Ação", content: "Veja o material", media: photo },
      { id: "a", label: "Enviar mensagem", kind: "Ação", content: "", media: { ...photo, kind: "audio", mime: "audio/ogg", name: "recado.ogg", path: photo.path.replace(".jpg", ".ogg") } },
    ],
    edges: [
      { source: "t", target: "s" },
      { source: "s", target: "a" },
    ],
  },
};
const sentMedia = stepFlow(mediaFlow, null, { text: "oi", at: noon, outsideHours: false });
assert.equal(sentMedia.actions[0]?.type, "send");
assert.equal(sentMedia.actions[0]?.type === "send" ? sentMedia.actions[0].media?.kind : "", "image");
assert.equal(sentMedia.actions[0]?.type === "send" ? sentMedia.actions[0].text : "", "Veja o material");
assert.equal(sentMedia.actions[1]?.type === "send" ? sentMedia.actions[1].media?.kind : "", "audio");
assert.equal(flowMedia(photo)?.kind, "image");
assert.equal(flowMedia({ ...photo, path: "../segredo.jpg" }), null);
assert.equal(flowMediaLabel("video"), "Vídeo");
assert.equal(flowMediaLabel("audio"), "Áudio");

const menuFlow: SavedFlow = {
  id: "menu",
  name: "Menu",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      { id: "menu", label: "Menu", kind: "Ação", content: "Como posso ajudar?", options: [{ id: "1", label: "Vendas" }, { id: "2", label: "Suporte" }] },
      { id: "a", label: "Enviar mensagem", kind: "Ação", content: "Time de vendas." },
      { id: "b", label: "Enviar mensagem", kind: "Ação", content: "Time de suporte." },
    ],
    edges: [
      { source: "t", target: "menu" },
      { source: "menu", target: "a", sourceHandle: "1" },
      { source: "menu", target: "b", sourceHandle: "2" },
    ],
  },
};
const menuStep = stepFlow(menuFlow, null, { text: "oi", at: noon, outsideHours: false });
assert.equal(menuStep.actions[0]?.type, "menu");
assert.equal(menuStep.run?.status, "waiting");
const sales = stepFlow(menuFlow, menuStep.run, { text: "Vendas", at: noon, outsideHours: false });
assert.equal(sales.actions[0]?.type === "send" ? sales.actions[0].text : "", "Time de vendas.");
const support = stepFlow(menuFlow, menuStep.run, { text: "2", at: noon, outsideHours: false });
assert.equal(support.actions[0]?.type === "send" ? support.actions[0].text : "", "Time de suporte.");
const numbered = stepFlow(menuFlow, menuStep.run, { text: "2 - Suporte", at: noon, outsideHours: false });
assert.equal(numbered.actions[0]?.type === "send" ? numbered.actions[0].text : "", "Time de suporte.");
const menuWaiting = menuStep.run;
const ignoredMenu = startInboundFlow([menuFlow], { text: "Oi", outsideHours: false, run: menuWaiting, at: noon });
assert.equal(ignoredMenu?.restart, false);
assert.equal(ignoredMenu?.step.actions.length, 0);
assert.equal(ignoredMenu?.step.run?.nodeId, "menu");
assert.equal(ignoredMenu?.step.run?.status, "waiting");
const tappedMenu = startInboundFlow([menuFlow], { text: "Suporte", outsideHours: false, run: menuWaiting, at: noon });
assert.equal(tappedMenu?.restart, false);
assert.equal(tappedMenu?.step.actions[0]?.type === "send" ? tappedMenu.step.actions[0].text : "", "Time de suporte.");
const manualHours: SavedFlow = { ...hoursFlow, id: "manual-hours", launch: "manual" };
assert.equal(chooseFlow([manualHours], { text: "oi", outsideHours: false, run: null }), null);
const startedManual = startInboundFlow([manualHours], { text: "oi", outsideHours: false, run: null, at: noon });
assert.equal(startedManual?.restart, false);
assert.equal(startedManual?.step.actions[0]?.type === "send" ? startedManual.step.actions[0].text : "", "Estamos abertos.");
const amongManuals = startInboundFlow([manualHours, { ...manualHours, id: "outro" }], { text: "oi", outsideHours: false, run: null, at: noon });
assert.equal(amongManuals?.flow.id, "manual-hours");
assert.equal(amongManuals?.step.actions[0]?.type === "send" ? amongManuals.step.actions[0].text : "", "Estamos abertos.");
const renamedHours: SavedFlow = {
  id: "renomeado",
  name: "Renomeado",
  launch: "manual",
  graph: {
    nodes: [
      { id: "h", label: "Horário", kind: "Gatilho", content: "" },
      { id: "yes", label: "Enviar mensagem", kind: "Ação", content: "Estamos fechados." },
      { id: "no", label: "Enviar mensagem", kind: "Ação", content: "Estamos abertos." },
    ],
    edges: [
      { source: "h", target: "yes", sourceHandle: "sim" },
      { source: "h", target: "no", sourceHandle: "nao" },
    ],
  },
};
const renamed = startInboundFlow([renamedHours], { text: "oi", outsideHours: false, run: null, at: noon });
assert.equal(renamed?.step.actions[0]?.type === "send" ? renamed.step.actions[0].text : "", "Estamos abertos.");
const emptyReceived: SavedFlow = {
  id: "vazio",
  name: "Vazio",
  graph: { nodes: [{ id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" }], edges: [] },
};
const skippedEmpty = startInboundFlow([emptyReceived, hoursFlow], { text: "oi", outsideHours: false, run: null, at: noon });
assert.equal(skippedEmpty?.flow.id, "hours");
assert.equal(skippedEmpty?.step.actions[0]?.type === "send" ? skippedEmpty.step.actions[0].text : "", "Estamos abertos.");
const duringWait = startInboundFlow([hoursFlow], {
  text: "Oi",
  outsideHours: false,
  run: { flowId: "hours", nodeId: "h", status: "delay", waitUntil: noon + 60_000, lastAnswer: "" },
  at: noon,
});
assert.equal(duringWait?.restart, true);
assert.equal(duringWait?.step.actions[0]?.type === "send" ? duringWait.step.actions[0].text : "", "Estamos abertos.");
const ignored = stepFlow(menuFlow, menuStep.run, { text: "outra", at: noon, outsideHours: false });
assert.equal(ignored.run?.nodeId, "menu");
assert.equal(ignored.actions.length, 0);
assert.equal(ignored.run?.status, "waiting");
const duplicated = cloneFlowSelection(
  [{ id: "a", x: 10, y: 20 }, { id: "b", x: 40, y: 20 }, { id: "c", x: 80, y: 20 }],
  [{ id: "ab", source: "a", target: "b", sourceHandle: "1" as const }, { id: "bc", source: "b", target: "c" }],
  ["a", "b"],
  (() => { let n = 0; return () => `n${(n += 1)}`; })(),
);
assert.deepEqual(duplicated.nodes.map((node) => [node.id, node.x, node.y]), [["n1", 58, 68], ["n2", 88, 68]]);
assert.deepEqual(duplicated.edges, [{ id: "n3", source: "n1", target: "n2", sourceHandle: "1" }]);
assert.deepEqual(flowDropPosition({ x: 10, y: 20 }, [{ x: 10, y: 20 }]), { x: 38, y: 48 });
assert.deepEqual(flowDropPosition({ x: 200, y: 80 }, []), { x: 200, y: 80 });
assert.equal(flowMenuOptions([{ id: "1", label: "  Vendas  " }, { id: "4", label: "Fora" }]).map((option) => option.label).join(","), "Vendas");
const menuButton = flowMenuButtonText("  Você já fez anúncio?  ");
assert.equal(menuButton.title, "\u3164");
assert.equal(`*${menuButton.title}*`.startsWith("**"), false);
assert.equal(`*${menuButton.title}*`.includes("undefined"), false);
assert.equal(menuButton.description, "Você já fez anúncio?");
assert.equal(menuButton.description.includes("*"), false);
const welcomeButton = flowMenuButtonText("Seja muito bem vindo á NEX!\nPara te atender melhor, informe:");
assert.equal(welcomeButton.title, "\u3164");
const welcomeBody = `*${welcomeButton.title}*\n\n${welcomeButton.description}\n`;
assert.equal(welcomeBody.startsWith("**"), false);
assert.equal(welcomeBody.includes("undefined"), false);
assert.equal(welcomeButton.description, "Seja muito bem vindo á NEX!\nPara te atender melhor, informe:");
assert.deepEqual(waitSetting("5"), { amount: 5, unit: "minutos" });
assert.deepEqual(waitSetting("30 segundos"), { amount: 30, unit: "segundos" });
assert.deepEqual(waitSetting("2 horas"), { amount: 2, unit: "horas" });
assert.equal(waitMilliseconds("30 segundos"), 30_000);
assert.equal(waitMilliseconds("2 horas"), 7_200_000);
assert.equal(waitMilliseconds(""), 60_000);
const waitFlow: SavedFlow = {
  id: "espera",
  name: "Espera",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      { id: "w", label: "Tempo de espera", kind: "Lógica", content: "45 segundos" },
    ],
    edges: [{ source: "t", target: "w" }],
  },
};
const waited = stepFlow(waitFlow, null, { text: "oi", at: noon, outsideHours: false });
assert.equal(waited.run?.status, "delay");
assert.equal(waited.run?.waitUntil, noon + 45_000);
assert.equal(previewFlowTurns(waitFlow.graph, ["oi"], false, noon).turns.find((turn) => turn.from === "bot")?.text, "Aguarda 45 s antes de continuar.");
const delayedBot: SavedFlow = {
  ...waitFlow,
  launch: "manual",
  graph: {
    nodes: [...waitFlow.graph.nodes, { id: "after", label: "Enviar mensagem", kind: "Ação", content: "Após áudio" }],
    edges: [...waitFlow.graph.edges, { source: "w", target: "after" }],
  },
};
const earlyReply = startInboundFlow([hoursFlow, delayedBot], { text: "Oi", run: waited.run, at: noon + 1000, outsideHours: false });
assert.equal(earlyReply?.restart, false);
assert.deepEqual(earlyReply?.step.run, waited.run);
assert.equal(earlyReply?.step.actions.length, 0);
const resumed = startInboundFlow([hoursFlow, delayedBot], { text: "", run: waited.run, at: noon + 45000, outsideHours: false });
assert.equal(resumed?.flow.id, delayedBot.id);
assert.equal(resumed?.step.actions[0]?.type === "send" && resumed.step.actions[0].text, "Após áudio");
const catalogFlow: SavedFlow = {
  id: "catalogo",
  name: "Catálogo",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      { id: "tag", label: "Adicionar etiqueta", kind: "Ação", content: "Cliente" },
      { id: "board", label: "Kanban", kind: "Ação", content: "Qualificação" },
    ],
    edges: [
      { source: "t", target: "tag" },
      { source: "tag", target: "board" },
    ],
  },
};
const catalogStep = stepFlow(catalogFlow, null, { text: "oi", at: noon, outsideHours: false });
assert.deepEqual(catalogStep.actions[0], { type: "tag", name: "Cliente" });
assert.deepEqual(catalogStep.actions[1], { type: "stage", name: "Qualificação" });
const legacyBoard = stepFlow(
  { ...catalogFlow, graph: { ...catalogFlow.graph, nodes: catalogFlow.graph.nodes.map((node) => (node.id === "board" ? { ...node, label: "Criar oportunidade" } : node)) } },
  null,
  { text: "oi", at: noon, outsideHours: false },
);
assert.equal(legacyBoard.actions[1]?.type, "stage");
const stopFlow: SavedFlow = {
  id: "parar",
  name: "Parar",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      { id: "m", label: "Enviar mensagem", kind: "Ação", content: "Vou transferir você." },
      { id: "s", label: "Parar Bot", kind: "Ação", content: "" },
      { id: "later", label: "Enviar mensagem", kind: "Ação", content: "Isso não deve sair." },
    ],
    edges: [
      { source: "t", target: "m" },
      { source: "m", target: "s" },
      { source: "s", target: "later" },
    ],
  },
};
const stopped = stepFlow(stopFlow, null, { text: "oi", at: noon, outsideHours: false });
assert.equal(stopped.actions.some((action) => action.type === "stop"), true);
assert.equal(stopped.actions.some((action) => action.type === "send" && action.text === "Isso não deve sair."), false);
assert.equal(stopped.run?.status, "done");
assert.equal(previewFlowTurns(stopFlow.graph, ["oi"], false, noon).turns.some((turn) => turn.text === "Bot desativado para este contato."), true);

const returnAudio = { kind: "audio" as const, name: "retorno.mp3", mime: "audio/mpeg", path: "11111111-1111-4111-8111-111111111111/flows/33333333-3333-4333-8333-333333333333.mp3" };
const returnFlow: SavedFlow = {
  id: "retorno",
  name: "Retorno",
  graph: {
    nodes: [
      { id: "h", label: "Fora do expediente", kind: "Gatilho", content: "" },
      { id: "hi", label: "Enviar mensagem", kind: "Ação", content: "Olá, tudo bem! Marcelo aqui..." },
      { id: "au", label: "Enviar mensagem", kind: "Ação", content: "Áudio retorno (online-audio-converter.com).mp3", media: returnAudio },
      { id: "ask", label: "Fazer pergunta", kind: "Ação", content: "Podemos conversar hoje?" },
      { id: "queue", label: "Encaminhar à fila", kind: "Ação", content: "" },
      { id: "end", label: "Encerrar fluxo", kind: "Ação", content: "" },
    ],
    edges: [
      { source: "h", target: "hi", sourceHandle: "nao" },
      { source: "hi", target: "au" },
      { source: "au", target: "ask" },
      { source: "ask", target: "queue" },
      { source: "queue", target: "end" },
    ],
  },
};
const scheduled = stepFlow(returnFlow, null, { text: "", at: noon, outsideHours: false, manual: true });
assert.equal(scheduled.actions[0]?.type === "send" ? scheduled.actions[0].text : "", "Olá, tudo bem! Marcelo aqui...");
assert.equal(scheduled.actions[1]?.type === "send" ? scheduled.actions[1].media?.kind : "", "audio");
assert.equal(scheduled.actions[2]?.type === "send" ? scheduled.actions[2].text : "", "Podemos conversar hoje?");
assert.equal(scheduled.run?.status, "waiting");
assert.equal(scheduled.actions.some((action) => action.type === "queue"), false);
const answeredReturn = stepFlow(returnFlow, scheduled.run, { text: "sim", at: noon + 1000, outsideHours: false });
assert.equal(answeredReturn.actions.some((action) => action.type === "queue"), true);
const closedManual = stepFlow(returnFlow, null, { text: "", at: night, outsideHours: true, manual: true });
assert.equal(closedManual.actions[0]?.type === "send" ? closedManual.actions[0].text : "", "Olá, tudo bem! Marcelo aqui...");
assert.equal(closedManual.actions[2]?.type === "send" ? closedManual.actions[2].text : "", "Podemos conversar hoje?");
const closedAutomatic = stepFlow(returnFlow, null, { text: "oi", at: night, outsideHours: true });
assert.equal(closedAutomatic.actions.length, 0);
assert.equal(manualFlowNotice({ plannedSend: true, delivered: false, owned: true }), "O bot não conseguiu enviar a mensagem no WhatsApp.");
assert.equal(manualFlowNotice({ plannedSend: false, delivered: false, owned: false }), "Esse bot não tem uma ação ligada ao gatilho.");
assert.equal(manualFlowNotice({ plannedSend: true, delivered: true, owned: true }), "");
const repeatMenuFlow: SavedFlow = {
  id: "menu",
  name: "Entrada",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      { id: "menu", label: "Menu", kind: "Ação", content: "Para te atender melhor, informe:", options: [{ id: "1", label: "Já sou cliente" }, { id: "2", label: "Não sou cliente" }] },
      { id: "ask", label: "Fazer pergunta", kind: "Ação", content: "Qual seu nome?" },
    ],
    edges: [
      { source: "t", target: "menu" },
      { source: "menu", target: "ask", sourceHandle: "2" },
    ],
  },
};
const opened = stepFlow(repeatMenuFlow, null, { text: "Olá", at: noon, outsideHours: false });
assert.equal(opened.actions.filter((action) => action.type === "menu").length, 1);
const waitingMenu = opened.run;
const chosen = stepFlow(repeatMenuFlow, waitingMenu, { text: "Não sou cliente", at: noon + 1000, outsideHours: false });
assert.equal(chosen.actions.some((action) => action.type === "menu"), false);
assert.equal(chosen.actions[0]?.type === "send" ? chosen.actions[0].text : "", "Qual seu nome?");
const foldedChoice = stepFlow(repeatMenuFlow, waitingMenu, { text: "Nao sou cliente", at: noon + 1500, outsideHours: false });
assert.equal(foldedChoice.actions[0]?.type === "send" ? foldedChoice.actions[0].text : "", "Qual seu nome?");
const repeated = stepFlow(repeatMenuFlow, chosen.run, { text: "Não sou cliente", at: noon + 2000, outsideHours: false });
assert.equal(repeated.actions.some((action) => action.type === "menu"), false);
assert.equal(repeated.actions.some((action) => action.type === "send" && action.text === "Qual seu nome?"), false);
const unmatched = stepFlow(repeatMenuFlow, waitingMenu, { text: "talvez", at: noon + 2500, outsideHours: false });
assert.equal(unmatched.actions.length, 0);
assert.equal(unmatched.run?.status, "waiting");
assert.equal(unmatched.run?.nodeId, "menu");
const keillaTriggers: SavedFlow = {
  id: "keilla",
  name: "Fluxo Gatilhos",
  graph: {
    nodes: [
      { id: "cg", label: "Palavra-chave", kind: "Gatilho", content: "#CG" },
      { id: "cg01", label: "Palavra-chave", kind: "Gatilho", content: "#CG01" },
      { id: "cg02", label: "Palavra-chave", kind: "Gatilho", content: "#CG02" },
      {
        id: "menu",
        label: "Menu",
        kind: "Ação",
        content: "Qual enquadramento do seu CNPJ?",
        options: [
          { id: "1", label: "MEI" },
          { id: "2", label: "SIMPLES" },
          { id: "3", label: "LTDA" },
        ],
      },
      { id: "mei", label: "Enviar mensagem", kind: "Ação", content: "Ok MEI" },
    ],
    edges: [
      { source: "cg", target: "menu" },
      { source: "cg01", target: "menu" },
      { source: "cg02", target: "menu" },
      { source: "menu", target: "mei", sourceHandle: "1" },
    ],
  },
};
assert.equal(stepFlow(keillaTriggers, null, { text: "#CG01", at: noon, outsideHours: false }).actions[0]?.type, "menu");
assert.equal(stepFlow(keillaTriggers, null, { text: "#CG01 - Quero saber", at: noon, outsideHours: false }).actions.length, 0);
assert.equal(stepFlow(keillaTriggers, null, { text: "#CG", at: noon, outsideHours: false }).actions[0]?.type, "menu");
const keillaOpened = stepFlow(keillaTriggers, null, { text: "#CG01", at: noon, outsideHours: false });
const keillaSpam = startInboundFlow([keillaTriggers], {
  text: "#CG02",
  outsideHours: false,
  run: keillaOpened.run,
  at: noon + 1000,
});
assert.equal(keillaSpam?.restart, false);
assert.equal(keillaSpam?.step.actions.length, 0);
assert.equal(keillaSpam?.step.run?.nodeId, "menu");
const keillaMei = stepFlow(keillaTriggers, keillaOpened.run, { text: "MEI", at: noon + 2000, outsideHours: false });
assert.equal(keillaMei.actions[0]?.type === "send" ? keillaMei.actions[0].text : "", "Ok MEI");
const danglingMenuFlow: SavedFlow = {
  id: "dangling",
  name: "Anuncio",
  graph: {
    nodes: [
      { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
      {
        id: "menu",
        label: "Menu",
        kind: "Ação",
        content: "Você já fez (ou ainda faz) anúncio em alguma plataforma?",
        options: [
          { id: "1", label: "Sim" },
          { id: "2", label: "Não" },
        ],
      },
      { id: "next", label: "Enviar mensagem", kind: "Ação", content: "Perfeito, vamos seguir." },
    ],
    edges: [{ source: "t", target: "menu" }],
  },
};
const danglingOpen = stepFlow(danglingMenuFlow, null, { text: "oi", at: noon, outsideHours: false });
const danglingSim = stepFlow(danglingMenuFlow, danglingOpen.run, { text: "Sim", at: noon + 1000, outsideHours: false });
assert.equal(danglingSim.actions.length, 0);
assert.equal(danglingSim.run?.status, "waiting");
assert.equal(danglingSim.run?.nodeId, "menu");
const queueNotice = stepFlow(
  {
    id: "queue-only",
    name: "Fila",
    graph: {
      nodes: [
        { id: "t", label: "Mensagem recebida", kind: "Gatilho", content: "" },
        { id: "q", label: "Encaminhar à fila", kind: "Ação", content: "" },
      ],
      edges: [{ source: "t", target: "q" }],
    },
  },
  null,
  { text: "oi", at: noon, outsideHours: false },
);
assert.equal(
  queueNotice.actions.some(
    (action) =>
      action.type === "send" &&
      action.text.includes("encaminhar para um atendente"),
  ),
  true,
);
assert.equal(queueNotice.actions.some((action) => action.type === "queue"), true);
const secondHello = startInboundFlow([repeatMenuFlow], { text: "segunda mensagem", outsideHours: false, run: { flowId: "menu", nodeId: "ask", status: "done", waitUntil: 0, lastAnswer: "Ana" }, at: noon + 3000 });
assert.equal(secondHello?.step.actions.filter((action) => action.type === "menu").length, 1);
assert.deepEqual(flowConnectionIds({ connectionIds: [" canal-a ", "canal-b", "canal-a", ""] }), ["canal-a", "canal-b"]);
assert.equal(flowMatchesConnection({ connectionIds: ["canal-a"] }, "canal-a"), true);
assert.equal(flowMatchesConnection({ connectionIds: ["canal-a"] }, "canal-b"), false);
assert.equal(flowMatchesConnection({ connectionIds: [] }, "canal-a"), true);
assert.deepEqual(
  flowsForConnection(
    [
      { id: "a", name: "A", graph, connectionIds: ["c1"] },
      { id: "b", name: "B", graph, connectionIds: ["c2"] },
      { id: "c", name: "C", graph, connectionIds: [] },
    ],
    "c1",
  ).map((item) => item.id),
  ["a"],
);
assert.deepEqual(
  flowsForConnection(
    [
      { id: "b", name: "B", graph, connectionIds: ["c2"] },
      { id: "c", name: "C", graph, connectionIds: [] },
    ],
    "c1",
  ).map((item) => item.id),
  ["c"],
);
assert.equal(
  autoFlowChannelConflict({
    flowId: "novo",
    connectionIds: ["c1"],
    others: [{ id: "legado", active: true, launch: "auto", connectionIds: [] }],
  }).length > 0,
  true,
);
assert.equal(
  autoFlowChannelConflict({
    flowId: "novo",
    connectionIds: ["c1"],
    others: [{ id: "velho", active: true, launch: "auto", connectionIds: ["c1", "c2"] }],
  }).length > 0,
  true,
);
assert.equal(
  autoFlowChannelConflict({
    flowId: "novo",
    connectionIds: ["c1"],
    others: [{ id: "manual", active: true, launch: "manual", connectionIds: ["c1"] }],
  }),
  "",
);
assert.equal(
  autoFlowChannelConflict({
    flowId: "velho",
    connectionIds: ["c1"],
    others: [{ id: "velho", active: true, launch: "auto", connectionIds: ["c1"] }],
  }),
  "",
);
