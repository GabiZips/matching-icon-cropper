module.exports = async function run(fixture, fixture2) {
  const wait = async (predicate, label = "condition") => {
    for (let i = 0; i < 300; i++) {
      if (predicate()) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("Timeout: " + label);
  };
  const tick = () => new Promise((r) => setTimeout(r, 40));
  const button = (text) =>
    [...document.querySelectorAll("button")].find(
      (b) => b.textContent === text,
    );
  const option = (text) =>
    [...document.querySelectorAll(".pair-settings label")]
      .find((label) => label.textContent === text)
      .querySelector("input");
  const assert = (condition, text) => {
    if (!condition) throw new Error(text);
  };
  const set = async (selector, value) => {
    const input = document.querySelector(selector);
    const proto =
      input.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(
      input,
      String(value),
    );
    input.dispatchEvent(
      new Event(input.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    );
    await tick();
  };
  const drop = async (file) => {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    document
      .querySelector("main")
      .dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer: transfer }),
      );
    await tick();
  };
  await wait(() => document.querySelector("main"), "mounted");
  await drop(new File(["broken"], "broken.png", { type: "image/png" }));
  await wait(
    () => document.querySelector("[role=alert]"),
    "invalid image message",
  );
  assert(
    !document.querySelector(".image-stage"),
    "Invalid image must not replace source",
  );
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 100;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "red";
  ctx.fillRect(0, 0, 100, 100);
  ctx.fillStyle = "#00ff00";
  ctx.fillRect(100, 0, 100, 100);
  const blob = await new Promise((r) => canvas.toBlob(r));
  await drop(new File([blob], "pair.png", { type: "image/png" }));
  await wait(() => document.querySelector(".image-stage"), "valid image");
  const square = option("Ambos em 1:1");
  const preventOverlap = option("Sem sobreposição");
  const joined = option("Mesmo tamanho e encostados");
  const readCrops = () => {
    const image = document.querySelector(".image-stage img");
    return [...document.querySelectorAll(".crop-box")].map(({ style }) => ({
      x: Math.round(parseFloat(style.left) * image.naturalWidth / 100),
      y: Math.round(parseFloat(style.top) * image.naturalHeight / 100),
      width: Math.round(parseFloat(style.width) * image.naturalWidth / 100),
      height: Math.round(parseFloat(style.height) * image.naturalHeight / 100),
    }));
  };
  const hasOverlap = ([a, b] = readCrops()) =>
    a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;
  const isJoined = ([a, b] = readCrops()) =>
    a.width === a.height && a.width === b.width && a.height === b.height &&
    ((a.y === b.y && Math.abs(a.x - b.x) === a.width) ||
      (a.x === b.x && Math.abs(a.y - b.y) === a.height));
  assert(!square.checked && !preventOverlap.checked && !joined.checked, "Pair options start off");
  await set('[aria-label="Proporção"]', "free");
  await set("[aria-label=width]", 100);
  await set("[aria-label=height]", 40);
  await set("[aria-label=x]", 70);
  button("Ícone 2").click();
  await tick();
  await set('[aria-label="Proporção"]', 4 / 3);
  assert(hasOverlap(), "Overlap is allowed by default");
  square.click();
  await tick();
  assert(readCrops().every((c) => c.width === c.height), "Both crops turn square");
  assert(document.querySelector('[aria-label="Proporção"]').disabled, "Pair ratio stays locked");
  assert(hasOverlap() && !preventOverlap.checked, "Square lock works independently");
  preventOverlap.click();
  await tick();
  assert(!hasOverlap(), "Enabling separation adjusts existing overlap");
  button("Desfazer").click();
  await tick();
  assert(hasOverlap() && square.checked && !preventOverlap.checked, "Undo restores pair settings and position");
  button("Refazer").click();
  await tick();
  assert(!hasOverlap() && preventOverlap.checked, "Redo separates the pair again");
  button("Ícone 1").click();
  await tick();
  await set("[aria-label=x]", 200);
  const [left, right] = readCrops();
  assert(left.x + left.width === right.x, "Numeric movement clamps at the shared edge");
  document.querySelector(".crop-box").dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
  );
  await tick();
  assert(readCrops()[0].x === left.x, "Keyboard movement respects the shared edge");
  await set("[aria-label=width]", 100);
  assert(!hasOverlap() && readCrops().every((c) => c.width === c.height), "Resizing respects both options");
  assert(readCrops()[0].x === left.x && readCrops()[0].width === left.width, "Resize stops at the shared edge");
  square.click();
  await tick();
  await set('[aria-label="Proporção"]', "free");
  await set("[aria-label=height]", 40);
  assert(readCrops()[0].width !== 40 && !hasOverlap(), "Separation also works with free proportions");
  preventOverlap.click();
  await tick();
  await set("[aria-label=x]", 200);
  assert(hasOverlap(), "Turning separation off allows overlapping again");
  assert(joined.disabled, "Joining requires two square crops");
  await set("[aria-label=x]", 110);
  square.click();
  await tick();
  joined.click();
  await tick();
  assert(joined.checked && isJoined() && !preventOverlap.checked, "Squares join independently of separation");
  button("Desfazer").click();
  await tick();
  assert(!joined.checked && hasOverlap(), "Undo restores the unjoined square pair");
  button("Refazer").click();
  await tick();
  assert(joined.checked && isJoined(), "Redo restores the joined pair");
  square.click();
  await tick();
  assert(document.querySelector('[aria-label="Proporção"]').disabled, "Joined pair stays square");
  await set("[aria-label=y]", 0);
  assert(isJoined() && readCrops()[0].y === 0, "Numeric position moves the joined pair");
  button("Ícone 2").click();
  await tick();
  const handle = document.querySelector(".crop-box i");
  const handleRect = handle.getBoundingClientRect();
  assert(
    document.elementFromPoint(handleRect.x + handleRect.width / 2, handleRect.y + handleRect.height / 2) === handle,
    "The first resize handle stays reachable when its joined neighbor is selected",
  );
  await set("[aria-label=height]", 80);
  assert(isJoined() && readCrops()[0].width === 80, "Resizing the second crop also resizes the first");
  joined.click();
  await tick();
  assert(!document.querySelector('[aria-label="Proporção"]').disabled, "Unjoining restores independent editing");
  button("Ícone 1").click();
  await tick();
  await set('[aria-label="Proporção"]', "free");
  await set("[aria-label=width]", 100);
  await set("[aria-label=height]", 100);
  await set("[aria-label=x]", 0);
  await set("[aria-label=y]", 0);
  button("Ícone 2").click();
  await tick();
  await set('[aria-label="Proporção"]', "free");
  await set("[aria-label=width]", 100);
  await set("[aria-label=height]", 100);
  await set("[aria-label=x]", 100);
  await set("[aria-label=y]", 0);
  const previews = document.querySelectorAll(".preview-frame img");
  assert(
    previews[0].style.width === "200%" && previews[1].style.left === "-100%",
    "Preview must map exact export crop",
  );
  button("Perfil redondo").click();
  await tick();
  assert(
    document.querySelectorAll(".preview-frame.circle").length === 2,
    "Circle preview",
  );
  button("Recorte completo").click();
  await tick();
  await set('[aria-label="Zoom da arte"]', 200);
  assert(
    document.querySelector(".image-stage").style.width === "200%",
    "Zoom updates stage",
  );
  await set('[aria-label="Zoom da arte"]', 100);
  button("Ícone 1").click();
  await tick();
  document.querySelector(".crop-box").focus();
  document
    .querySelector(".crop-box")
    .dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  await tick();
  assert(
    document.querySelector("[aria-label=x]").value === "1",
    "Arrow moves one pixel",
  );
  button("Desfazer").click();
  await tick();
  assert(document.querySelector("[aria-label=x]").value === "0", "Undo");
  button("Refazer").click();
  await tick();
  assert(document.querySelector("[aria-label=x]").value === "1", "Redo");
  button("Desfazer").click();
  await tick();
  square.click();
  preventOverlap.click();
  joined.click();
  await tick();
  assert(joined.checked && isJoined(), "Joined pair is ready for export");
  await set('[aria-label="Tamanho de saída"]', 512);
  button("Salvar a dupla em uma pasta").click();
  await wait(
    () =>
      document
        .querySelector(".success-message")
        ?.textContent.includes("2 arquivo"),
    "paired PNG worker export",
  );
  const bytes = Uint8Array.from(atob(fixture), (c) => c.charCodeAt(0));
  await drop(new File([bytes], "transparent.gif", { type: "image/gif" }));
  await wait(
    () => document.querySelector(".image-stage img")?.complete,
    "gif load",
  );
  assert(square.checked && preventOverlap.checked && joined.checked && isJoined(), "Pair options apply to the next image");
  joined.click();
  square.click();
  preventOverlap.click();
  await tick();
  await set('[aria-label="Proporção"]', "free");
  await set("[aria-label=width]", 2);
  await set("[aria-label=height]", 2);
  await set("[aria-label=x]", 0);
  await set("[aria-label=y]", 0);
  await set('[aria-label="Tamanho de saída"]', 0);
  button("Salvar Ícone 1").click();
  await wait(
    () =>
      document
        .querySelector(".success-message")
        ?.textContent.includes("1 arquivo"),
    "GIF worker export",
  );
  await drop(
    new File(
      [Uint8Array.from(atob(fixture2), (c) => c.charCodeAt(0))],
      "disposal.gif",
      { type: "image/gif" },
    ),
  );
  await set("[aria-label=width]", 2);
  await set("[aria-label=height]", 2);
  await set("[aria-label=x]", 0);
  await set("[aria-label=y]", 0);
  button("Salvar Ícone 1").click();
  await wait(
    () =>
      document
        .querySelector(".success-message")
        ?.textContent.includes("1 arquivo"),
    "GIF disposal worker export",
  );
  await set('[aria-label="Tamanho de saída"]', 2048);
  button("Salvar Ícone 1").click();
  await wait(() => button("Cancelar exportação"), "cancel button");
  button("Cancelar exportação").click();
  await tick();
  assert(
    document
      .querySelector(".success-message")
      .textContent.includes("cancelada"),
    "Cancellation message",
  );
  joined.click();
  preventOverlap.click();
  await tick();
  assert(preventOverlap.checked && joined.checked, "Pair options are enabled before loading a single pixel");
  canvas.width = canvas.height = 1;
  const tiny = await new Promise((r) => canvas.toBlob(r));
  await drop(new File([tiny], "single-pixel.png", { type: "image/png" }));
  await wait(() => preventOverlap.disabled, "single-pixel image");
  assert(!preventOverlap.checked && !joined.checked && joined.disabled, "A single pixel cannot be split into a pair");
  return "UI and worker checks passed";
};
