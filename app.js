const palette = ["#176b5d", "#b83f4a", "#2f5f9f", "#b07a18", "#6b4aa8", "#27805d", "#c2572d", "#3d7f91"];
const storeKey = "forsakringskalkylator.offers.v1";

const fmt = new Intl.NumberFormat("sv-SE", {
  style: "currency",
  currency: "SEK",
  maximumFractionDigits: 0
});

const state = {
  selectedColor: palette[0],
  mode: "claim",
  offers: loadOffers()
};

const el = {
  form: document.querySelector("#offerForm"),
  name: document.querySelector("#name"),
  coverage: document.querySelector("#coverage"),
  monthly: document.querySelector("#monthly"),
  fixed: document.querySelector("#fixed"),
  variable: document.querySelector("#variable"),
  swatches: document.querySelector("#swatches"),
  damage: document.querySelector("#damage"),
  damageValue: document.querySelector("#damageValue"),
  chartMax: document.querySelector("#chartMax"),
  chart: document.querySelector("#chart"),
  table: document.querySelector("#offersTable"),
  analysis: document.querySelector("#analysis"),
  offerCount: document.querySelector("#offerCount"),
  bestNow: document.querySelector("#bestNow"),
  worstNow: document.querySelector("#worstNow"),
  breakevenNow: document.querySelector("#breakevenNow"),
  claimMode: document.querySelector("#claimMode"),
  totalMode: document.querySelector("#totalMode"),
  seedButton: document.querySelector("#seedButton"),
  clearButton: document.querySelector("#clearButton"),
  exportButton: document.querySelector("#exportButton")
};

function loadOffers() {
  try {
    return JSON.parse(localStorage.getItem(storeKey)) || [];
  } catch {
    return [];
  }
}

function saveOffers() {
  localStorage.setItem(storeKey, JSON.stringify(state.offers));
}

function money(value) {
  return fmt.format(Math.round(value)).replace("SEK", "kr");
}

function numberValue(input) {
  return Math.max(0, Number(input.value) || 0);
}

function annualCost(offer) {
  return offer.monthly * 12;
}

function claimOutlay(offer, damage) {
  const coveredDamage = Math.min(damage, offer.coverage);
  const fixedPart = Math.min(offer.fixed, coveredDamage);
  const remaining = Math.max(0, coveredDamage - fixedPart);
  const variablePart = remaining * (offer.variable / 100);
  const uncovered = Math.max(0, damage - offer.coverage);
  return fixedPart + variablePart + uncovered;
}

function displayCost(offer, damage) {
  const claim = claimOutlay(offer, damage);
  return state.mode === "total" ? claim + annualCost(offer) : claim;
}

function currentDamage() {
  return numberValue(el.damage);
}

function makeOfferFromForm() {
  const name = el.name.value.trim() || `Försäkring ${state.offers.length + 1}`;
  return {
    id: crypto.randomUUID(),
    name,
    coverage: numberValue(el.coverage),
    monthly: numberValue(el.monthly),
    fixed: numberValue(el.fixed),
    variable: Math.min(100, numberValue(el.variable)),
    color: state.selectedColor
  };
}

function renderSwatches() {
  el.swatches.innerHTML = "";
  palette.forEach((color) => {
    const button = document.createElement("button");
    button.className = `swatch${color === state.selectedColor ? " active" : ""}`;
    button.type = "button";
    button.style.background = color;
    button.setAttribute("aria-label", `Välj färg ${color}`);
    button.addEventListener("click", () => {
      state.selectedColor = color;
      renderSwatches();
    });
    el.swatches.appendChild(button);
  });
}

function renderTable() {
  const damage = currentDamage();
  el.offerCount.textContent = `${state.offers.length} erbjudanden sparade`;
  if (!state.offers.length) {
    el.table.innerHTML = `<tr><td colspan="6" class="empty-state">Lägg till minst två erbjudanden för att se breakeven och jämförelse.</td></tr>`;
    return;
  }

  const rows = state.offers
    .map((offer) => {
      const claim = claimOutlay(offer, damage);
      const total = claim + annualCost(offer);
      return `
        <tr>
          <td>
            <div class="offer-name">
              <span class="color-dot" style="background:${offer.color}"></span>
              ${escapeHtml(offer.name)}
            </div>
          </td>
          <td>${money(offer.coverage)}</td>
          <td>${money(annualCost(offer))}</td>
          <td>${money(offer.fixed)} + ${offer.variable}%</td>
          <td>${money(claim)} <span class="muted-cell">(${money(total)} med årspremie)</span></td>
          <td><button class="delete-button" data-delete="${offer.id}" type="button">Ta bort</button></td>
        </tr>
      `;
    })
    .join("");
  el.table.innerHTML = rows;
}

function renderSummary() {
  const damage = currentDamage();
  el.damageValue.textContent = money(damage);

  if (!state.offers.length) {
    el.bestNow.textContent = "-";
    el.worstNow.textContent = "-";
    el.breakevenNow.textContent = "-";
    return;
  }

  const ranked = state.offers
    .map((offer) => ({ offer, cost: displayCost(offer, damage) }))
    .sort((a, b) => a.cost - b.cost);

  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  el.bestNow.textContent = `${best.offer.name}, ${money(best.cost)}`;
  el.worstNow.textContent = `${worst.offer.name}, ${money(worst.cost)}`;
  el.breakevenNow.textContent = findBreakevenText();
}

function findBreakevenText() {
  if (state.offers.length < 2) return "-";
  const max = numberValue(el.chartMax);
  const step = Math.max(500, Math.round(max / 400));
  let previousBest = null;

  for (let damage = 0; damage <= max; damage += step) {
    const best = state.offers
      .map((offer) => ({ offer, cost: displayCost(offer, damage) }))
      .sort((a, b) => a.cost - b.cost)[0];

    if (previousBest && previousBest.offer.id !== best.offer.id) {
      return `ca ${money(damage)}`;
    }
    previousBest = best;
  }
  return "ingen inom grafen";
}

function renderAnalysis() {
  if (!state.offers.length) {
    el.analysis.innerHTML = `<div class="empty-state">Analysen visas när du har sparat erbjudanden.</div>`;
    return;
  }

  const damage = currentDamage();
  const max = numberValue(el.chartMax);
  const lowDamage = Math.round(max * 0.1);
  const highDamage = max;
  const cheapestLow = cheapestAt(lowDamage);
  const cheapestHigh = cheapestAt(highDamage);
  const mostExpensiveNow = state.offers
    .map((offer) => ({ offer, cost: displayCost(offer, damage) }))
    .sort((a, b) => b.cost - a.cost)[0];

  el.analysis.innerHTML = `
    <article class="analysis-card">
      <span>Låg skada</span>
      <strong>${escapeHtml(cheapestLow.offer.name)}</strong>
      <p>Billigast runt ${money(lowDamage)} med ${money(cheapestLow.cost)} i ${modeLabel()}.</p>
    </article>
    <article class="analysis-card">
      <span>Hög skada</span>
      <strong>${escapeHtml(cheapestHigh.offer.name)}</strong>
      <p>Starkast vid ${money(highDamage)}. Här märks försäkringsbelopp och rörlig självrisk mest.</p>
    </article>
    <article class="analysis-card">
      <span>Dyrast vid vald skada</span>
      <strong>${escapeHtml(mostExpensiveNow.offer.name)}</strong>
      <p>Kostar ${money(mostExpensiveNow.cost)} vid ${money(damage)} i valt visningsläge.</p>
    </article>
  `;
}

function cheapestAt(damage) {
  return state.offers
    .map((offer) => ({ offer, cost: displayCost(offer, damage) }))
    .sort((a, b) => a.cost - b.cost)[0];
}

function modeLabel() {
  return state.mode === "total" ? "skada + årspremie" : "egen skadekostnad";
}

function renderChart() {
  const canvas = el.chart;
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.scale(dpr, dpr);

  const width = rect.width;
  const height = rect.height;
  const pad = { top: 24, right: 26, bottom: 46, left: 72 };
  const maxDamage = numberValue(el.chartMax);
  const costs = [];

  state.offers.forEach((offer) => {
    for (let i = 0; i <= 80; i += 1) {
      const damage = (maxDamage / 80) * i;
      costs.push(displayCost(offer, damage));
    }
  });

  const maxCost = Math.max(1000, ...costs) * 1.08;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  drawGrid(ctx, width, height, pad, maxDamage, maxCost);

  if (!state.offers.length) {
    ctx.fillStyle = "#66726e";
    ctx.font = "16px Arial";
    ctx.fillText("Spara erbjudanden för att rita kostnadskurvor.", pad.left, height / 2);
    return;
  }

  state.offers.forEach((offer) => {
    ctx.beginPath();
    for (let i = 0; i <= 120; i += 1) {
      const damage = (maxDamage / 120) * i;
      const x = pad.left + (damage / maxDamage) * (width - pad.left - pad.right);
      const y = height - pad.bottom - (displayCost(offer, damage) / maxCost) * (height - pad.top - pad.bottom);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = offer.color;
    ctx.lineWidth = 3;
    ctx.stroke();
  });

  const selectedDamage = currentDamage();
  const markerX = pad.left + (selectedDamage / maxDamage) * (width - pad.left - pad.right);
  ctx.strokeStyle = "rgba(22,33,31,0.38)";
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(markerX, pad.top);
  ctx.lineTo(markerX, height - pad.bottom);
  ctx.stroke();
  ctx.setLineDash([]);

  drawLegend(ctx, width, state.offers);
}

function drawGrid(ctx, width, height, pad, maxDamage, maxCost) {
  ctx.strokeStyle = "#e3e7e2";
  ctx.fillStyle = "#66726e";
  ctx.lineWidth = 1;
  ctx.font = "12px Arial";

  for (let i = 0; i <= 4; i += 1) {
    const y = pad.top + ((height - pad.top - pad.bottom) / 4) * i;
    const value = maxCost * (1 - i / 4);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(shortMoney(value), 12, y + 4);
  }

  for (let i = 0; i <= 4; i += 1) {
    const x = pad.left + ((width - pad.left - pad.right) / 4) * i;
    const value = maxDamage * (i / 4);
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, height - pad.bottom);
    ctx.stroke();
    ctx.fillText(shortMoney(value), x - 24, height - 18);
  }
}

function drawLegend(ctx, width, offers) {
  let x = 78;
  let y = 18;
  ctx.font = "12px Arial";
  offers.forEach((offer) => {
    const text = offer.name.slice(0, 18);
    ctx.fillStyle = offer.color;
    ctx.fillRect(x, y - 9, 10, 10);
    ctx.fillStyle = "#16211f";
    ctx.fillText(text, x + 15, y);
    x += Math.min(180, 34 + text.length * 7);
    if (x > width - 170) {
      x = 78;
      y += 18;
    }
  });
}

function shortMoney(value) {
  if (value >= 1000000) return `${Math.round(value / 1000000)} mkr`;
  if (value >= 1000) return `${Math.round(value / 1000)} tkr`;
  return `${Math.round(value)} kr`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderModeButtons() {
  el.claimMode.classList.toggle("active", state.mode === "claim");
  el.totalMode.classList.toggle("active", state.mode === "total");
}

function renderAll() {
  renderModeButtons();
  renderSummary();
  renderTable();
  renderAnalysis();
  renderChart();
}

function addSeedOffers() {
  state.offers = [
    { id: crypto.randomUUID(), name: "Bas", coverage: 120000, monthly: 149, fixed: 1500, variable: 25, color: palette[0] },
    { id: crypto.randomUUID(), name: "Trygg", coverage: 120000, monthly: 249, fixed: 1000, variable: 10, color: palette[1] },
    { id: crypto.randomUUID(), name: "Max", coverage: 240000, monthly: 399, fixed: 500, variable: 5, color: palette[2] }
  ];
  saveOffers();
  renderAll();
}

function exportCsv() {
  const rows = [
    ["Namn", "Forsakringsbelopp", "Manadskostnad", "Arskostnad", "Fast sjalvrisk", "Rorlig sjalvrisk", "Kostnad vid vald skada"]
  ];
  const damage = currentDamage();
  state.offers.forEach((offer) => {
    rows.push([
      offer.name,
      offer.coverage,
      offer.monthly,
      annualCost(offer),
      offer.fixed,
      offer.variable,
      claimOutlay(offer, damage)
    ]);
  });
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "forsakringsjamforelse.csv";
  link.click();
  URL.revokeObjectURL(url);
}

el.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const offer = makeOfferFromForm();
  state.offers.push(offer);
  state.selectedColor = palette[state.offers.length % palette.length];
  saveOffers();
  el.name.value = `Försäkring ${state.offers.length + 1}`;
  renderSwatches();
  renderAll();
});

el.table.addEventListener("click", (event) => {
  const id = event.target.dataset.delete;
  if (!id) return;
  state.offers = state.offers.filter((offer) => offer.id !== id);
  saveOffers();
  renderAll();
});

el.damage.addEventListener("input", renderAll);
el.chartMax.addEventListener("change", () => {
  el.damage.max = el.chartMax.value;
  if (currentDamage() > Number(el.chartMax.value)) el.damage.value = el.chartMax.value;
  renderAll();
});
el.claimMode.addEventListener("click", () => {
  state.mode = "claim";
  renderAll();
});
el.totalMode.addEventListener("click", () => {
  state.mode = "total";
  renderAll();
});
el.seedButton.addEventListener("click", addSeedOffers);
el.clearButton.addEventListener("click", () => {
  state.offers = [];
  saveOffers();
  renderAll();
});
el.exportButton.addEventListener("click", exportCsv);
window.addEventListener("resize", renderChart);

renderSwatches();
renderAll();
