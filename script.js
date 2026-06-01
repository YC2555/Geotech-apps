/*
 * script.js
 *
 * Este script implementa a lógica do método de Van der Veen (1953) para
 * interpretação de provas de carga em estacas. Ele busca o valor de
 * capacidade última (R) que maximiza o coeficiente de correlação (r²)
 * no gráfico de -ln(1 - P/R) versus recalque. O usuário fornece
 * listas de cargas (P) e recalques (ρ) e o algoritmo devolve R, a
 * inclinação da regressão e o r² correspondente. Além disso é traçada
 * uma curva ajustada para comparação com os dados experimentais.
 */

// Função utilitária para converter string de entrada em array de números
function parseNumberArray(str) {
  /*
   * Converte uma string de números separados por quebras de linha, espaços ou
   * ponto e vírgula em um array de floats. A vírgula é interpretada como
   * separador decimal e por isso não é utilizada como delimitador.
   */
  const trimmed = str.trim();
  if (!trimmed) return [];
  // divide por novas linhas, ponto e vírgula ou espaços consecutivos
  const tokens = trimmed.split(/[\n\r;]+|\s+/);
  const result = [];
  for (const token of tokens) {
    if (!token) continue;
    // substitui vírgula decimal por ponto antes da conversão
    const t = token.replace(',', '.');
    const val = parseFloat(t);
    if (!isNaN(val)) result.push(val);
  }
  return result;
}

// Converte um token em número, tratando separadores decimais.
function parseTokenToFloat(token) {
  let t = token.trim();
  if (!t) return NaN;
  // Se contiver ponto e vírgula como separador decimal ou milhares
  // Quando há ponto e vírgula, assume‑se que o ponto é separador de milhares e a vírgula é decimal (ex: 1.234,56).
  if (t.includes(',') && t.includes('.')) {
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (t.includes(',')) {
    // Apenas vírgula: substitui por ponto
    t = t.replace(',', '.');
  }
  const val = parseFloat(t);
  return val;
}

// Função para analisar as entradas e gerar arrays de P e s
function parseInputs(loadsStr, settlementsStr) {
  // Esta função analisa a área de dados de entrada. Cada linha pode conter
  // dois valores (carga e recalque) separados por ponto e vírgula ou espaços.
  // A vírgula é tratada como separador decimal. Se nenhum par for
  // identificado, tenta interpretar as listas separadamente.
  const lines = loadsStr.trim().split(/\n|\r/).filter(l => l.trim() !== '');
  let P = [];
  let S = [];
  let pairDetected = false;
  for (const line of lines) {
    const parts = line.split(/[;\s]+/).filter(t => t.trim() !== '');
    const nums = parts.map(parseTokenToFloat).filter(v => !isNaN(v));
    if (nums.length >= 2) {
      P.push(nums[0]);
      S.push(nums[1]);
      pairDetected = true;
    }
  }
  if (pairDetected) {
    return { P, S };
  }
  // Fallback para caso de duas listas separadas
  const Pvals = parseNumberArray(loadsStr);
  const Svals = parseNumberArray(settlementsStr);
  if (Pvals.length > 0 && Svals.length === Pvals.length) {
    return { P: Pvals, S: Svals };
  }
  return { P: [], S: [] };
}

// Função principal para calcular a capacidade última
function computeUltimateCapacity(P, S, method) {
  // Remove pares com P ou s menores ou iguais a zero
  const filtered = [];
  for (let i = 0; i < P.length; i++) {
    if (P[i] > 0 && S[i] > 0) {
      filtered.push({ P: P[i], S: S[i] });
    }
  }
  if (filtered.length < 3) {
    return null;
  }
  const Ps = filtered.map(obj => obj.P);
  const Ss = filtered.map(obj => obj.S);
  const n = Ps.length;
  const Pmax = Math.max(...Ps);
  // Pré‑calcular somatórios de X (recalques) para método Aoki
  const sumX_global = Ss.reduce((acc, val) => acc + val, 0);
  const sumX2_global = Ss.reduce((acc, val) => acc + val * val, 0);

  /**
   * Avalia a regressão para um dado R.
   * Retorna null se algum ratio >= 1 ou se os denominadores forem inválidos.
   */
  function evaluateForR(R) {
    let sumY = 0;
    let sumY2 = 0;
    let sumXY = 0;
    // Calcula Y para cada ponto
    for (let j = 0; j < n; j++) {
      const ratio = Ps[j] / R;
      if (ratio >= 1) {
        return null;
      }
      const y = -Math.log(1 - ratio);
      sumY += y;
      sumY2 += y * y;
      sumXY += Ss[j] * y;
    }
    let slope, intercept, r2;
    if (method === 'aoki') {
      const denomSlope = (n * sumX2_global - sumX_global * sumX_global);
      if (denomSlope === 0) return null;
      slope = (n * sumXY - sumX_global * sumY) / denomSlope;
      intercept = (sumY - slope * sumX_global) / n;
      const denomY = (n * sumY2 - sumY * sumY);
      const denomX = denomSlope;
      if (denomY <= 0) return null;
      r2 = (slope * slope * denomX) / denomY;
    } else {
      // Método original: intercepto zero
      if (sumX2_global === 0 || sumY2 === 0) return null;
      slope = sumXY / sumX2_global;
      intercept = 0;
      r2 = (sumXY * sumXY) / (sumX2_global * sumY2);
    }
    return { r2, slope, intercept };
  }

  // Intervalo inicial para R
  const Rmin = Pmax * 1.01;
  const Rmax = Pmax * 4;
  // Parâmetro da seção áurea
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = Rmin;
  let b = Rmax;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let f_c = evaluateForR(c);
  let f_d = evaluateForR(d);
  let iter = 0;
  const maxIter = 50;
  // Loop de busca para maximizar r2
  while ((b - a) > 1e-3 && iter < maxIter) {
    iter++;
    // Ajusta em caso de avaliações nulas
    if (!f_c) {
      a = c;
      c = d;
      f_c = f_d;
      d = a + phi * (b - a);
      f_d = evaluateForR(d);
      continue;
    }
    if (!f_d) {
      b = d;
      d = c;
      f_d = f_c;
      c = b - phi * (b - a);
      f_c = evaluateForR(c);
      continue;
    }
    if (f_c.r2 > f_d.r2) {
      b = d;
      d = c;
      f_d = f_c;
      c = b - phi * (b - a);
      f_c = evaluateForR(c);
    } else {
      a = c;
      c = d;
      f_c = f_d;
      d = a + phi * (b - a);
      f_d = evaluateForR(d);
    }
  }
  // Recolhe candidatos de fim do intervalo e dos pontos internos
  const candidateRs = [];
  const f_a = evaluateForR(a);
  if (f_a) candidateRs.push({ R: a, ...f_a });
  const f_b = evaluateForR(b);
  if (f_b) candidateRs.push({ R: b, ...f_b });
  if (f_c) candidateRs.push({ R: c, ...f_c });
  if (f_d) candidateRs.push({ R: d, ...f_d });
  if (candidateRs.length === 0) return null;
  candidateRs.sort((u, v) => v.r2 - u.r2);
  const best = candidateRs[0];
  const bestR = best.R;
  const bestSlope = best.slope;
  const bestIntercept = best.intercept;
  const bestR2 = best.r2;
  // Calcula curva prevista para plotagem usando o ajuste obtido
  const maxS = Math.max(...Ss);
  const curveX = [];
  const curveY = [];
  const numPts = 100;
  for (let i = 0; i <= numPts; i++) {
    const x = (maxS * 1.1) * (i / numPts);
    const yPred = bestIntercept + bestSlope * x;
    const pPred = bestR * (1 - Math.exp(-yPred));
    curveX.push(x);
    curveY.push(pPred);
  }
  return {
    ultimateCapacity: bestR,
    rSquared: bestR2,
    slope: bestSlope,
    intercept: bestIntercept,
    dataX: Ss,
    dataY: Ps,
    curveX,
    curveY
  };
}

// Função para desenhar o gráfico num canvas
function drawChart(ctx, dataX, dataY, curveX, curveY, diameter) {
  const canvas = ctx.canvas;
  const width = canvas.width;
  const height = canvas.height;
  // Limpa
  ctx.clearRect(0, 0, width, height);
  // Margens
  const margin = 50;
  const plotWidth = width - 2 * margin;
  const plotHeight = height - 2 * margin;
  // Determina limites dos dados e ajusta escala pelo diâmetro
  const maxDataX = Math.max(...dataX, ...curveX);
  const minX = 0;
  // Use 10% do diâmetro como referência mínima de escala horizontal
  const refX = diameter ? (0.1 * diameter) : 0;
  const maxX = Math.max(maxDataX, refX);
  const maxY = Math.max(...dataY, ...curveY);
  // Desenha eixos
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 1;
  // Eixo X
  ctx.beginPath();
  ctx.moveTo(margin, height - margin);
  ctx.lineTo(width - margin, height - margin);
  ctx.stroke();
  // Eixo Y
  ctx.beginPath();
  ctx.moveTo(margin, height - margin);
  ctx.lineTo(margin, margin);
  ctx.stroke();
  // Função para converter coordenadas de dados em coordenadas de tela
  function toScreenX(x) {
    return margin + ((x - minX) / (maxX - minX)) * plotWidth;
  }
  function toScreenY(y) {
    return height - margin - ((y) / maxY) * plotHeight;
  }
  // Desenha ticks e rótulos nos eixos
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#333';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // ticks eixo X em incrementos de 5 mm
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const xStep = 5;
  for (let val = 0; val <= maxX + 1e-6; val += xStep) {
    const x = toScreenX(val);
    // linha de tick
    ctx.beginPath();
    ctx.moveTo(x, height - margin);
    ctx.lineTo(x, height - margin + 5);
    ctx.stroke();
    ctx.fillText(Math.round(val).toString(), x, height - margin + 8);
  }
  // ticks eixo Y com passo divisível por 25, 50 ou 100
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  // Valor aproximado do passo para 5 divisões
  const approxStep = maxY / 5;
  let yStep;
  if (approxStep <= 50) {
    yStep = Math.ceil(approxStep / 25) * 25;
  } else if (approxStep <= 250) {
    yStep = Math.ceil(approxStep / 50) * 50;
  } else {
    yStep = Math.ceil(approxStep / 100) * 100;
  }
  if (!yStep || yStep <= 0) yStep = 25;
  for (let val = 0; val <= maxY + yStep / 2; val += yStep) {
    const y = toScreenY(val);
    ctx.beginPath();
    ctx.moveTo(margin - 5, y);
    ctx.lineTo(margin, y);
    ctx.stroke();
    ctx.fillText(Math.round(val).toString(), margin - 8, y);
  }
  // Títulos dos eixos
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Recalque, s (mm)', margin + plotWidth / 2, height - 5);
  ctx.save();
  ctx.translate(15, margin + plotHeight / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textBaseline = 'bottom';
  ctx.fillText('Carga, P (kN)', 0, 0);
  ctx.restore();
  // Desenha pontos experimentais (inclui a origem 0,0)
  ctx.fillStyle = '#d9534f';
  for (let i = 0; i < dataX.length; i++) {
    const x = toScreenX(dataX[i]);
    const y = toScreenY(dataY[i]);
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  // ponto de origem (0,0)
  const originX = toScreenX(0);
  const originY = toScreenY(0);
  ctx.beginPath();
  ctx.arc(originX, originY, 3, 0, 2 * Math.PI);
  ctx.fill();
  // Desenha curva ajustada
  ctx.strokeStyle = '#0275d8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < curveX.length; i++) {
    const x = toScreenX(curveX[i]);
    const y = toScreenY(curveY[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Desenha legenda no canto inferior direito, ligeiramente acima do eixo X
  const legendWidth = 150;
  const legendHeight = 50;
  const legendX = width - margin - legendWidth;
  // Levanta a legenda alguns pixels acima do eixo X (eixo inferior)
  const legendY = height - margin - legendHeight - 20;
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillRect(legendX, legendY, legendWidth, legendHeight);
  ctx.strokeStyle = '#ccc';
  ctx.strokeRect(legendX, legendY, legendWidth, legendHeight);
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#333';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  // símbolo ponto
  const dotRadius = 4;
  // Dados experimentais
  ctx.fillStyle = '#d9534f';
  ctx.beginPath();
  ctx.arc(legendX + 10 + dotRadius, legendY + 15, dotRadius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = '#333';
  ctx.fillText('Dados experimentais', legendX + 10 + dotRadius * 2 + 6, legendY + 15);
  // Curva ajustada
  ctx.fillStyle = '#0275d8';
  ctx.fillRect(legendX + 10, legendY + 30, dotRadius * 2, dotRadius);
  ctx.fillStyle = '#333';
  ctx.fillText('Curva ajustada', legendX + 10 + dotRadius * 2 + 6, legendY + 30 + dotRadius / 2);
}

// Configura evento do botão
document.addEventListener('DOMContentLoaded', () => {
  const computeBtn = document.getElementById('computeBtn');
  // Campos de entrada separados para cargas e recalques
  const loadField = document.getElementById('loadInput');
  const settlementField = document.getElementById('settlementInput');
  const resultsDiv = document.getElementById('results');
  const canvas = document.getElementById('chart');
  const ctx = canvas.getContext('2d');
  const methodSelect = document.getElementById('methodSelect');
  const diameterInput = document.getElementById('diameter');
  const queriesDiv = document.getElementById('queries');
  const queryLoadInput = document.getElementById('queryLoad');
  const querySettlementInput = document.getElementById('querySettlement');
  const settlementResultSpan = document.getElementById('settlementResult');
  const loadResultSpan = document.getElementById('loadResult');
  const computeSettlementBtn = document.getElementById('computeSettlementBtn');
  const computeLoadBtn = document.getElementById('computeLoadBtn');
  const helpBtn = document.getElementById('helpBtn');
  const helpModal = document.getElementById('helpModal');
  const closeHelp = document.getElementById('closeHelp');
  let lastFit = null;

  computeBtn.addEventListener('click', () => {
    // Analisa as entradas de carga e recalque fornecendo ambos os campos
    const inputs = parseInputs(loadField.value, settlementField.value);
    const P = inputs.P;
    const S = inputs.S;
    if (P.length !== S.length || P.length === 0) {
      resultsDiv.innerHTML = '<p style="color:red">Erro: o número de valores de carga e recalque deve ser igual e maior que zero.</p>';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      queriesDiv.style.display = 'none';
      lastFit = null;
      return;
    }
    const method = methodSelect.value;
    const result = computeUltimateCapacity(P, S, method);
    if (!result) {
      resultsDiv.innerHTML = '<p style="color:red">Não foi possível calcular o ajuste. Verifique os dados de entrada.</p>';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      queriesDiv.style.display = 'none';
      lastFit = null;
      return;
    }
    // Atualiza última solução
    lastFit = {
      method,
      R: result.ultimateCapacity,
      slope: result.slope,
      intercept: result.intercept
    };
    // Monta resultados
    const R = result.ultimateCapacity;
    const r2 = result.rSquared;
    const slope = result.slope;
    const intercept = result.intercept;
    // Parâmetros a e b: a = intercepto, b = slope
    // Arredondamento de R para o múltiplo de 10 mais próximo, conforme planilha
    const Rrounded = Math.round(R / 10) * 10;
    const r2str = r2.toFixed(4);
    resultsDiv.innerHTML =
      `<p><strong>Capacidade de carga estimada (R)</strong>: ${Rrounded} kN <span>(r² = ${r2str})</span></p>` +
      `<p><strong>Parâmetro a (intercepto)</strong>: ${intercept.toFixed(5)}</p>` +
      `<p><strong>Parâmetro b (inclinação)</strong>: ${slope.toFixed(5)}</p>`;
    // Desenha gráfico com escala baseada no diâmetro
    const diameter = parseFloat(diameterInput.value) || 0;
    drawChart(ctx, result.dataX, result.dataY, result.curveX, result.curveY, diameter);
    // Habilita área de consultas
    queriesDiv.style.display = 'block';
    settlementResultSpan.textContent = '';
    loadResultSpan.textContent = '';
    queryLoadInput.value = '';
    querySettlementInput.value = '';
  });

  // Cálculo de s dado P
  computeSettlementBtn.addEventListener('click', () => {
    if (!lastFit) return;
    const Pval = parseFloat(queryLoadInput.value);
    if (isNaN(Pval) || Pval <= 0) {
      settlementResultSpan.textContent = ' (valor inválido)';
      return;
    }
    if (Pval >= lastFit.R) {
      settlementResultSpan.textContent = ' (P ≥ R)';
      return;
    }
    let s;
    const Y = -Math.log(1 - Pval / lastFit.R);
    if (lastFit.method === 'aoki') {
      s = (Y - lastFit.intercept) / lastFit.slope;
    } else {
      s = Y / lastFit.slope;
    }
    settlementResultSpan.textContent = ` → s ≈ ${s.toFixed(4)} mm`;
  });
  // Cálculo de P dado s
  computeLoadBtn.addEventListener('click', () => {
    if (!lastFit) return;
    const sval = parseFloat(querySettlementInput.value);
    if (isNaN(sval) || sval < 0) {
      loadResultSpan.textContent = ' (valor inválido)';
      return;
    }
    let Y;
    if (lastFit.method === 'aoki') {
      Y = lastFit.intercept + lastFit.slope * sval;
    } else {
      Y = lastFit.slope * sval;
    }
    const Ppred = lastFit.R * (1 - Math.exp(-Y));
    if (Ppred >= lastFit.R) {
      loadResultSpan.textContent = ` → P ≥ R`;
    } else {
      loadResultSpan.textContent = ` → P ≈ ${Ppred.toFixed(2)} kN`;
    }
  });

  // Ajuda
  helpBtn.addEventListener('click', () => {
    helpModal.style.display = 'flex';
  });
  closeHelp.addEventListener('click', () => {
    helpModal.style.display = 'none';
  });
});