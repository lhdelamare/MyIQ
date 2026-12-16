import PDFDocument from 'pdfkit';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CognitiveReport } from './reportGenerator';
import {
  formatDurationPtBr,
  formatPercentPtBr,
  formatScorePtBr,
  formatSecondsPtBr,
  formatWeightPtBr,
  INSUFFICIENT_DATA_LABEL,
  roundDisplay1,
} from './formatters';

export const REPORTS_STORAGE_DIR = path.resolve(__dirname, '../../storage/reports');

export interface PdfReportData {
  reportId: string;
  userName: string;
  userEmail: string;
  completedAt: string;
  siteName: string;
  report: CognitiveReport;
}

const COLORS = {
  navy: '#0B1120',
  navyMid: '#131C31',
  navyLight: '#1E293B',
  violet: '#7C3AED',
  violetDark: '#5B21B6',
  violetSoft: '#EDE9FE',
  violetLight: '#A78BFA',
  slate: '#475569',
  muted: '#94A3B8',
  bgLight: '#F8FAFC',
  border: '#E2E8F0',
  emerald: '#059669',
  emeraldSoft: '#ECFDF5',
  amber: '#B45309',
  amberSoft: '#FFFBEB',
  amberBorder: '#FDE68A',
  red: '#B91C1C',
  redSoft: '#FEF2F2',
  redBorder: '#FECACA',
  white: '#FFFFFF',
};

const TOTAL_PAGES = 6;

export function ensureReportsStorageDir(): void {
  if (!fs.existsSync(REPORTS_STORAGE_DIR)) {
    fs.mkdirSync(REPORTS_STORAGE_DIR, { recursive: true });
  }
}

export function getReportPdfPath(reportId: string): string {
  const safeId = reportId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(REPORTS_STORAGE_DIR, `report-${safeId}.pdf`);
}

export function deleteCachedReportPdf(reportId: string): void {
  try {
    const filePath = getReportPdfPath(reportId);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup error
  }
}

function formatDatePtBr(iso: string): string {
  const date = new Date(iso.includes('T') ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function truncateText(text: string, maxChars: number): string {
  if (!text) return '';
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`;
}

function drawPageChrome(
  doc: PDFKit.PDFDocument,
  pageNumber: number,
  sectionTitle: string,
  siteName: string,
  reportCode: string,
  algoVersion: string
): void {
  const pw = doc.page.width;
  const ph = doc.page.height;

  // Top slim header
  doc.rect(0, 0, pw, 48).fill(COLORS.navy);
  doc.rect(0, 48, pw, 3).fill(COLORS.violet);

  doc
    .fillColor(COLORS.white)
    .font('Helvetica-Bold')
    .fontSize(11)
    .text(siteName.toUpperCase(), 48, 17, { characterSpacing: 1.8 });

  doc
    .fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(9)
    .text(sectionTitle, 48, 18, { width: pw - 96, align: 'right' });

  // Bottom footer + pagination
  doc
    .moveTo(48, ph - 44)
    .lineTo(pw - 48, ph - 44)
    .lineWidth(0.7)
    .strokeColor(COLORS.border)
    .stroke();

  doc
    .fillColor(COLORS.muted)
    .font('Helvetica')
    .fontSize(7.8)
    .text(
      `${siteName} • Relatório #${reportCode} • Algoritmo v${algoVersion} • Caráter informativo e recreativo`,
      48,
      ph - 34,
      { lineBreak: false }
    );

  doc
    .fillColor(COLORS.slate)
    .font('Helvetica-Bold')
    .fontSize(8)
    .text(`Página ${pageNumber} de ${TOTAL_PAGES}`, 48, ph - 34, {
      width: pw - 96,
      align: 'right',
      lineBreak: false,
    });
}

function drawRadarChart(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  radius: number,
  categories: Array<{ label: string; percentage: number | null; percentageFormatted: string }>
): void {
  const count = categories.length;
  if (count < 3) return;

  const angleFor = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / count;

  // Concentric reference pentagons (20%, 40%, 60%, 80%, 100%)
  for (const pct of [20, 40, 60, 80, 100]) {
    const r = (radius * pct) / 100;
    doc.save();
    for (let i = 0; i < count; i++) {
      const a = angleFor(i);
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (i === 0) doc.moveTo(x, y);
      else doc.lineTo(x, y);
    }
    doc.closePath();
    doc
      .lineWidth(pct === 100 ? 1.1 : 0.6)
      .strokeColor(pct === 100 ? '#CBD5E1' : '#E2E8F0')
      .stroke();
    doc.restore();
  }

  // Axis spokes
  for (let i = 0; i < count; i++) {
    const a = angleFor(i);
    doc
      .moveTo(cx, cy)
      .lineTo(cx + radius * Math.cos(a), cy + radius * Math.sin(a))
      .lineWidth(0.7)
      .strokeColor('#CBD5E1')
      .stroke();
  }

  // Scale tick labels on vertical top axis
  for (const pct of [40, 80, 100]) {
    const ty = cy - (radius * pct) / 100;
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(7)
      .text(`${pct}%`, cx + 4, ty - 4, { lineBreak: false });
  }

  // Data polygon using exact display-consistent percentages (0 for null so vertex sits at center)
  const pts: Array<[number, number]> = categories.map((cat, i) => {
    const a = angleFor(i);
    const val = cat.percentage !== null ? roundDisplay1(cat.percentage) : 0;
    const r = (radius * Math.max(0, Math.min(100, val))) / 100;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });

  doc.save();
  pts.forEach(([x, y], i) => {
    if (i === 0) doc.moveTo(x, y);
    else doc.lineTo(x, y);
  });
  doc.closePath();
  doc.fillOpacity(0.28).fillColor(COLORS.violet).fill();
  doc.restore();

  doc.save();
  pts.forEach(([x, y], i) => {
    if (i === 0) doc.moveTo(x, y);
    else doc.lineTo(x, y);
  });
  doc.closePath();
  doc.lineWidth(2.2).strokeColor(COLORS.violet).stroke();
  doc.restore();

  for (const [x, y] of pts) {
    doc.circle(x, y, 3.6).fill(COLORS.violet);
    doc.circle(x, y, 1.6).fill(COLORS.white);
  }

  // Perimeter labels
  categories.forEach((cat, i) => {
    const a = angleFor(i);
    const labelR = radius + 24;
    const lx = cx + labelR * Math.cos(a);
    const ly = cy + labelR * Math.sin(a);

    const boxW = 122;
    let xPos = lx - boxW / 2;
    let align: 'left' | 'center' | 'right' = 'center';
    if (Math.cos(a) > 0.35) {
      xPos = lx - 6;
      align = 'left';
    } else if (Math.cos(a) < -0.35) {
      xPos = lx - boxW + 6;
      align = 'right';
    }
    const yPos = ly - 10;

    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(cat.label, xPos, yPos, { width: boxW, align, lineBreak: false });
    doc
      .fillColor(COLORS.violet)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(cat.percentageFormatted, xPos, yPos + 11, {
        width: boxW,
        align,
        lineBreak: false,
      });
  });
}

function drawDifficultyVerticalBarChart(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  width: number,
  height: number,
  levels: Array<{
    difficulty: number;
    weight: number;
    percentage: number | null;
    percentageFormatted?: string;
    correct: number;
    total: number;
  }>
): void {
  const chartLeft = x + 36;
  const chartRight = x + width - 14;
  const chartTop = y + 14;
  const chartBottom = y + height - 34;
  const plotW = chartRight - chartLeft;
  const plotH = chartBottom - chartTop;

  for (const pct of [0, 25, 50, 75, 100]) {
    const gy = chartBottom - (plotH * pct) / 100;
    doc
      .moveTo(chartLeft, gy)
      .lineTo(chartRight, gy)
      .lineWidth(pct === 0 ? 1 : 0.6)
      .strokeColor(pct === 0 ? '#94A3B8' : '#E2E8F0')
      .stroke();

    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(7.5)
      .text(`${pct}%`, x, gy - 4, { width: 30, align: 'right', lineBreak: false });
  }

  const slotW = plotW / Math.max(1, levels.length);
  const barW = Math.min(44, slotW * 0.52);

  levels.forEach((lvl, idx) => {
    const barCenterX = chartLeft + slotW * idx + slotW / 2;
    const barX = barCenterX - barW / 2;
    const pctNum = lvl.percentage !== null ? roundDisplay1(lvl.percentage) : 0;
    const barH = lvl.total > 0 && pctNum > 0 ? Math.max(3, (plotH * pctNum) / 100) : 0;
    const barY = chartBottom - barH;
    const pctLabel =
      lvl.total > 0
        ? lvl.percentageFormatted || formatPercentPtBr(lvl.percentage)
        : '—';

    if (barH > 0) {
      doc
        .roundedRect(barX, barY, barW, barH, 4)
        .fill(lvl.difficulty >= 4 ? COLORS.violet : COLORS.navyLight);
    }

    doc
      .fillColor(lvl.total > 0 ? COLORS.navy : COLORS.muted)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(pctLabel, barCenterX - 28, (barH > 0 ? barY : chartBottom) - 13, {
        width: 56,
        align: 'center',
        lineBreak: false,
      });

    doc
      .fillColor(COLORS.navyLight)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(`Nível ${lvl.difficulty}`, barCenterX - 30, chartBottom + 7, {
        width: 60,
        align: 'center',
        lineBreak: false,
      });

    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(7.2)
      .text(`peso ${formatWeightPtBr(lvl.weight)}`, barCenterX - 30, chartBottom + 18, {
        width: 60,
        align: 'center',
        lineBreak: false,
      });
  });
}

export function generatePdfToFile(filePath: string, data: PdfReportData): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      autoFirstPage: true,
      info: {
        Title: `Relatório Cognitivo Avançado - ${data.siteName}`,
        Author: data.siteName,
        Subject: 'Relatório Avançado de Avaliação Cognitiva e Raciocínio Lógico',
      },
    });

    const stream = fs.createWriteStream(filePath);
    stream.on('finish', () => resolve());
    stream.on('error', (err) => reject(err));
    doc.on('error', (err) => reject(err));
    doc.pipe(stream);

    const pw = doc.page.width;
    const ph = doc.page.height;
    const cw = pw - 96;
    const { report } = data;
    const m = report.metrics;
    const reportCode = data.reportId.slice(0, 8).toUpperCase();
    const algoVersion = report.algorithmVersion || report.version || '4.0.0';

    const classification = report.performanceClassification || report.classification;
    const weightedScoreVal =
      report.weightedScore !== undefined ? report.weightedScore : m.cognitiveScore;
    const weightedScoreStr =
      report.weightedScoreFormatted || formatScorePtBr(weightedScoreVal);
    const accuracyVal = report.accuracy !== undefined ? report.accuracy : m.accuracy;
    const accuracyStr = report.accuracyFormatted || formatPercentPtBr(accuracyVal);
    const answeredAccuracyVal =
      report.answeredAccuracy !== undefined ? report.answeredAccuracy : m.answeredAccuracy ?? null;
    const answeredAccuracyStr =
      report.answeredAccuracyFormatted || formatPercentPtBr(answeredAccuracyVal);
    const completionVal =
      report.completionRate !== undefined ? report.completionRate : m.completionRate;
    const completionStr = report.completionRateFormatted || formatPercentPtBr(completionVal);
    const answeredCount =
      m.answeredQuestions !== undefined
        ? m.answeredQuestions
        : m.totalQuestions - m.unansweredQuestions;

    const speedAnalysis = report.responseSpeedAnalysis;
    const speedLabel = speedAnalysis?.label || report.timeAnalysis?.paceLabel || INSUFFICIENT_DATA_LABEL;
    const speedAvgStr =
      speedAnalysis?.averageFormatted ||
      formatSecondsPtBr(report.timeAnalysis?.averageTimePerQuestionSeconds ?? m.averageTimePerQuestionSeconds);
    const speedMedianStr =
      speedAnalysis?.medianFormatted || formatSecondsPtBr(m.medianTimePerQuestionSeconds ?? null);
    const speedTotalStr =
      speedAnalysis?.totalSessionFormatted || formatDurationPtBr(m.totalTimeSeconds);
    const speedSourceLabel =
      speedAnalysis?.sourceLabel ||
      report.timeAnalysis?.sourceLabel ||
      'Tempo médio por pergunta respondida';
    const speedSummary = speedAnalysis?.interpretation || report.timeAnalysis?.summary || '';

    const quality = report.attemptQuality;

    const categoryRows = (report.categoryScores || report.categoryAnalysis || []).map((c) => ({
      ...c,
      percentageFormatted: c.percentageFormatted || formatPercentPtBr(c.percentage),
      bandLabel:
        c.strengthClassification?.label ||
        c.classification?.label ||
        c.bandLabel ||
        INSUFFICIENT_DATA_LABEL,
    }));

    const diffLevels = (report.difficultyAnalysis?.levels || report.difficultyScores || []).map(
      (l) => ({
        ...l,
        percentageFormatted: l.percentageFormatted || formatPercentPtBr(l.percentage),
      })
    );

    // =========================================================================
    // PAGE 1: COVER PAGE (CAPA)
    // =========================================================================
    doc.rect(0, 0, pw, ph).fill(COLORS.navy);

    doc.save();
    doc.fillOpacity(0.14).circle(pw - 60, 120, 170).fill(COLORS.violet);
    doc.fillOpacity(0.08).circle(80, ph - 120, 200).fill('#6366F1');
    doc.restore();

    // Brand logo on cover (uses Logo.png if present, otherwise vector emblem)
    const brandingLogoPath = path.resolve(__dirname, '../../uploads/branding/logo.png');
    if (fs.existsSync(brandingLogoPath)) {
      doc.roundedRect(48, 56, 74, 74, 14).fill(COLORS.white);
      doc.image(brandingLogoPath, 54, 62, { fit: [62, 62], align: 'center', valign: 'center' });
      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(22)
        .text(data.siteName.toUpperCase(), 136, 82, { characterSpacing: 2.2 });
    } else {
      doc.roundedRect(48, 64, 44, 44, 10).fill(COLORS.violet);
      doc.roundedRect(57, 73, 11, 11, 3).fill(COLORS.white);
      doc.circle(79, 78, 5.5).lineWidth(2).strokeColor(COLORS.white).stroke();
      doc.circle(62, 95, 5.5).lineWidth(2).strokeColor(COLORS.white).stroke();
      doc.polygon([79, 90], [84, 95], [79, 100], [74, 95]).fill('#DDD6FE');

      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(22)
        .text(data.siteName.toUpperCase(), 106, 75, { characterSpacing: 2.5 });
    }

    doc.roundedRect(48, 172, 224, 26, 13).fill('#2E1065');
    doc.roundedRect(48, 172, 224, 26, 13).lineWidth(0.8).strokeColor(COLORS.violet).stroke();
    doc
      .fillColor('#DDD6FE')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('RELATÓRIO AVANÇADO DE DESEMPENHO', 48, 181, { width: 224, align: 'center' });

    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(32)
      .text('Avaliação Cognitiva\ne Raciocínio Lógico', 48, 224, { width: cw, lineGap: 4 });

    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(12)
      .text(
        'Mapeamento detalhado em matrizes visuais, sequências visuais, raciocínio espacial, raciocínio numérico e raciocínio lógico.',
        48,
        322,
        { width: cw - 40, lineGap: 4 }
      );

    doc.rect(48, 390, 90, 4).fill(COLORS.violet);

    const coverCardY = 430;
    doc.roundedRect(48, coverCardY, cw, 232, 14).fill(COLORS.navyMid);
    doc.roundedRect(48, coverCardY, cw, 232, 14).lineWidth(1).strokeColor('#334155').stroke();

    doc
      .fillColor(COLORS.violetLight)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('PARTICIPANTE', 72, coverCardY + 22);
    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(data.userName, 72, coverCardY + 36, { width: cw - 48 });
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(10)
      .text(data.userEmail, 72, coverCardY + 60);

    doc
      .moveTo(72, coverCardY + 86)
      .lineTo(48 + cw - 24, coverCardY + 86)
      .lineWidth(0.7)
      .strokeColor('#334155')
      .stroke();

    const cCols = [
      { label: 'DATA DA AVALIAÇÃO', value: formatDatePtBr(data.completedAt) },
      { label: 'IDENTIFICAÇÃO / VERSÃO', value: `#${reportCode} • v${algoVersion}` },
      {
        label: 'PONTUAÇÃO PONDERADA',
        value: weightedScoreVal !== null ? `${weightedScoreStr} / 100` : INSUFFICIENT_DATA_LABEL,
      },
    ];
    cCols.forEach((col, i) => {
      const cx = 72 + i * 155;
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Bold')
        .fontSize(7.6)
        .text(col.label, cx, coverCardY + 102);
      doc
        .fillColor(i === 2 ? COLORS.violetLight : COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .text(col.value, cx, coverCardY + 117, { width: 148 });
    });

    doc.roundedRect(72, coverCardY + 148, cw - 48, 30, 8).fill('#1E293B');
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(8.8)
      .text('Classificação interna (pontuação ponderada):  ', 86, coverCardY + 158, {
        continued: true,
      })
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .text(classification.label);

    if (quality) {
      const qBg =
        quality.level === 'interpret_with_caution'
          ? '#451A03'
          : quality.level === 'attention_recommended'
          ? '#3B2F0B'
          : '#064E3B';
      const qText =
        quality.level === 'interpret_with_caution'
          ? '#FDE68A'
          : quality.level === 'attention_recommended'
          ? '#FEF08A'
          : '#A7F3D0';
      doc.roundedRect(72, coverCardY + 186, cw - 48, 28, 8).fill(qBg);
      doc
        .fillColor(qText)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(
          `Qualidade da tentativa (heurística interna): ${quality.label} (${quality.totalPoints} ${
            quality.totalPoints === 1 ? 'ponto de alerta' : 'pontos de alerta'
          })`,
          86,
          coverCardY + 195
        );
    }

    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(8)
      .text(
        'Documento de caráter exclusivamente informativo e recreativo. Não constitui avaliação psicológica, diagnóstico clínico ou teste de QI cientificamente validado.',
        48,
        ph - 76,
        { width: cw, align: 'center', lineGap: 2.5 }
      );

    // =========================================================================
    // PAGE 2: RESUMO GERAL, INDICADORES E QUALIDADE DA TENTATIVA
    // =========================================================================
    doc.addPage();
    drawPageChrome(doc, 2, 'Resumo Geral e Indicadores', data.siteName, reportCode, algoVersion);

    doc.fillColor(COLORS.violet).font('Helvetica-Bold').fontSize(9).text('SEÇÃO 01', 48, 70);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(19)
      .text('Resumo Geral e Indicadores', 48, 83);

    // Hero classification box (uses weighted score!)
    const summaryText = truncateText(
      report.summary?.general || report.generalSummary || '',
      520
    );
    doc.roundedRect(48, 114, cw, 134, 10).fill(COLORS.bgLight);
    doc.roundedRect(48, 114, cw, 134, 10).lineWidth(1).strokeColor(COLORS.border).stroke();
    doc.roundedRect(60, 126, 132, 110, 8).fill(COLORS.navy);

    doc
      .fillColor(COLORS.violetLight)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('PONTUAÇÃO PONDERADA', 60, 137, { width: 132, align: 'center' });
    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(29)
      .text(weightedScoreStr, 60, 156, { width: 132, align: 'center' });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(7.6)
      .text('Escala interna 0 a 100', 60, 193, { width: 132, align: 'center' });
    doc
      .fillColor('#94A3B8')
      .font('Helvetica')
      .fontSize(7.2)
      .text(`Acertos: ${m.correctAnswers}/${m.totalQuestions} (${accuracyStr})`, 60, 211, {
        width: 132,
        align: 'center',
      });

    doc
      .fillColor(COLORS.violet)
      .font('Helvetica-Bold')
      .fontSize(7.8)
      .text(`FAIXA INTERNA DA PONTUAÇÃO PONDERADA (${classification.rangeLabel})`, 206, 126);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(classification.label, 206, 139);
    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(8.4)
      .text(summaryText, 206, 159, { width: cw - 170, lineGap: 2 });

    // 6 KPI Cards (2 rows x 3 columns)
    const kpiItems = [
      {
        label: 'Questões / Respondidas',
        value: `${answeredCount} / ${m.totalQuestions}`,
        sub: `Conclusão: ${completionStr}`,
      },
      {
        label: 'Aproveitamento Geral',
        value: accuracyStr,
        sub: `${m.correctAnswers} acertos • ${m.incorrectAnswers} erros`,
      },
      {
        label: 'Precisão nas Respondidas',
        value: answeredAccuracyStr,
        sub: `${m.unansweredQuestions} em branco`,
      },
      {
        label: 'Tempo Total da Sessão',
        value: speedTotalStr,
        sub: 'Duração registrada',
      },
      {
        label: speedAnalysis?.isEstimated
          ? 'Tempo Médio (Estimativa)'
          : 'Tempo Médio / Pergunta',
        value: speedAvgStr,
        sub: speedLabel,
      },
      {
        label: 'Tempo Mediano / Pergunta',
        value: speedMedianStr,
        sub:
          speedAnalysis?.source === 'measured_per_question'
            ? 'Medido nas respondidas'
            : 'Sem tempos individuais',
      },
    ];

    const kpiW = (cw - 24) / 3;
    const kpiH = 66;
    kpiItems.forEach((k, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const kx = 48 + col * (kpiW + 12);
      const ky = 260 + row * (kpiH + 10);
      doc.roundedRect(kx, ky, kpiW, kpiH, 8).fill(COLORS.white);
      doc.roundedRect(kx, ky, kpiW, kpiH, 8).lineWidth(0.8).strokeColor(COLORS.border).stroke();
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .text(k.label.toUpperCase(), kx + 10, ky + 10, { width: kpiW - 20 });
      doc
        .fillColor(COLORS.navy)
        .font('Helvetica-Bold')
        .fontSize(13.5)
        .text(k.value, kx + 10, ky + 25, { width: kpiW - 20 });
      doc
        .fillColor(COLORS.slate)
        .font('Helvetica')
        .fontSize(7.6)
        .text(k.sub, kx + 10, ky + 46, { width: kpiW - 20 });
    });

    // Attempt Quality Indicator Box
    const qualTop = 414;
    const isCaution = quality?.level === 'interpret_with_caution';
    const isAttn = quality?.level === 'attention_recommended';
    const qFill = isCaution ? COLORS.redSoft : isAttn ? COLORS.amberSoft : COLORS.emeraldSoft;
    const qStroke = isCaution ? COLORS.redBorder : isAttn ? COLORS.amberBorder : '#A7F3D0';
    const qAccent = isCaution ? COLORS.red : isAttn ? COLORS.amber : COLORS.emerald;

    doc.roundedRect(48, qualTop, cw, 114, 9).fill(qFill);
    doc.roundedRect(48, qualTop, cw, 114, 9).lineWidth(0.9).strokeColor(qStroke).stroke();
    doc
      .fillColor(qAccent)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(
        `INDICADOR DE QUALIDADE DA TENTATIVA (HEURÍSTICA INTERNA — NÃO ALTERA PONTUAÇÃO)`,
        62,
        qualTop + 11
      );
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text(
        `${quality?.label || 'Sem alertas identificados'} (${quality?.totalPoints ?? 0} ${
          (quality?.totalPoints ?? 0) === 1 ? 'ponto de alerta' : 'pontos de alerta'
        })`,
        62,
        qualTop + 24
      );

    const alertSummaryLines =
      quality && quality.alerts.length > 0
        ? quality.alerts
            .slice(0, 3)
            .map((a) => `• ${a.title} (+${a.points}): ${a.explanation}`)
            .join('\n')
        : 'Nenhum alerta heurístico foi identificado nesta tentativa. A ausência de alertas não constitui garantia científica de validade.';
    doc
      .fillColor(COLORS.navyLight)
      .font('Helvetica')
      .fontSize(8)
      .text(truncateText(alertSummaryLines, 420), 62, qualTop + 42, {
        width: cw - 28,
        lineGap: 1.8,
      });

    // Internal Band Reference Scale (5 bands)
    const scaleTop = 542;
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text('Escala Interna de Desempenho (Pontuação Ponderada)', 48, scaleTop);

    const bandsList = [
      { key: 'initial', range: '0 até < 40', label: 'Desempenho inicial' },
      { key: 'developing', range: '40 até < 60', label: 'Desempenho em desenvolvimento' },
      { key: 'intermediate', range: '60 até < 75', label: 'Desempenho intermediário' },
      { key: 'high', range: '75 até < 90', label: 'Desempenho elevado' },
      { key: 'very_high', range: '90 até 100', label: 'Desempenho muito elevado' },
    ];

    bandsList.forEach((b, idx) => {
      const by = scaleTop + 20 + idx * 27;
      const isCurrent = classification.key === b.key;
      doc.roundedRect(48, by, cw, 22, 5).fill(isCurrent ? COLORS.violetSoft : COLORS.bgLight);
      doc
        .roundedRect(48, by, cw, 22, 5)
        .lineWidth(isCurrent ? 1.2 : 0.6)
        .strokeColor(isCurrent ? COLORS.violet : COLORS.border)
        .stroke();

      doc
        .fillColor(isCurrent ? COLORS.violetDark : COLORS.navyLight)
        .font('Helvetica-Bold')
        .fontSize(8.4)
        .text(b.range, 60, by + 6.5, { width: 92 });
      doc
        .fillColor(isCurrent ? COLORS.navy : COLORS.slate)
        .font(isCurrent ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.4)
        .text(b.label, 156, by + 6.5);

      if (isCurrent) {
        doc
          .fillColor(COLORS.violet)
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(`SUA FAIXA (${weightedScoreStr}/100)`, 48, by + 6.5, {
            width: cw - 12,
            align: 'right',
          });
      }
    });

    // Weight formula note
    doc.roundedRect(48, 706, cw, 54, 8).fill(COLORS.bgLight);
    doc.roundedRect(48, 706, cw, 54, 8).lineWidth(0.7).strokeColor(COLORS.border).stroke();
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text('FÓRMULA DA PONTUAÇÃO PONDERADA (PESOS: 1,00 • 1,25 • 1,50 • 1,75 • 2,00)', 62, 715);
    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Soma dos pesos das respostas corretas (${formatWeightPtBr(
          m.earnedWeight
        )}) ÷ Soma dos pesos de todas as perguntas (${formatWeightPtBr(
          m.totalWeight
        )}) × 100 = ${weightedScoreStr} pontos (escala interna 0 a 100).`,
        62,
        730,
        { width: cw - 28, lineGap: 2 }
      );

    // =========================================================================
    // PAGE 3: PERFIL COGNITIVO E GRÁFICOS
    // =========================================================================
    doc.addPage();
    drawPageChrome(doc, 3, 'Perfil Cognitivo e Gráficos', data.siteName, reportCode, algoVersion);

    doc.fillColor(COLORS.violet).font('Helvetica-Bold').fontSize(9).text('SEÇÃO 02', 48, 74);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('Perfil Cognitivo e Gráficos', 48, 88);
    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(9.2)
      .text(
        'Visualização comparativa do percentual de acertos observado em cada categoria (classificação individual por percentual da categoria).',
        48,
        116,
        { width: cw }
      );

    // Radar Chart Card
    doc.roundedRect(48, 146, cw, 306, 10).fill(COLORS.white);
    doc.roundedRect(48, 146, cw, 306, 10).lineWidth(0.9).strokeColor(COLORS.border).stroke();
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('Gráfico Radar das 5 Categorias', 64, 160);

    drawRadarChart(
      doc,
      pw / 2,
      310,
      100,
      categoryRows.map((c) => ({
        label: c.label,
        percentage: c.percentage,
        percentageFormatted: c.percentageFormatted,
      }))
    );

    // Horizontal Bar Chart Card
    doc.roundedRect(48, 470, cw, 288, 10).fill(COLORS.white);
    doc.roundedRect(48, 470, cw, 288, 10).lineWidth(0.9).strokeColor(COLORS.border).stroke();
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('Gráfico de Barras — Aproveitamento por Categoria (%)', 64, 486);

    categoryRows.forEach((cat, idx) => {
      const rowY = 516 + idx * 45;
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9.2).text(cat.label, 64, rowY);
      doc
        .fillColor(COLORS.violet)
        .font('Helvetica-Bold')
        .fontSize(8.8)
        .text(`${cat.percentageFormatted} (${cat.correct}/${cat.total}) • ${cat.bandLabel}`, 64, rowY, {
          width: cw - 32,
          align: 'right',
        });

      const barW = cw - 32;
      doc.roundedRect(64, rowY + 15, barW, 11, 5.5).fill('#E2E8F0');
      const pctVal = cat.percentage !== null ? roundDisplay1(cat.percentage) : 0;
      if (pctVal > 0) {
        const fillW = Math.max(8, (barW * pctVal) / 100);
        doc
          .roundedRect(64, rowY + 15, fillW, 11, 5.5)
          .fill(pctVal >= 75 ? COLORS.violet : COLORS.navyLight);
      }
    });

    // =========================================================================
    // PAGE 4: ANÁLISE INDIVIDUAL DAS CINCO CATEGORIAS
    // =========================================================================
    doc.addPage();
    drawPageChrome(doc, 4, 'Análise das Cinco Categorias', data.siteName, reportCode, algoVersion);

    doc.fillColor(COLORS.violet).font('Helvetica-Bold').fontSize(9).text('SEÇÃO 03', 48, 74);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('Análise das Cinco Categorias', 48, 88);
    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(9.2)
      .text(
        'Classificação individual baseada no percentual de acertos de cada categoria. Somente categorias com 75% ou mais configuram ponto forte observado.',
        48,
        116,
        { width: cw }
      );

    categoryRows.forEach((cat, idx) => {
      const cardY = 144 + idx * 123;
      const cardH = 112;
      const pctVal = cat.percentage !== null ? roundDisplay1(cat.percentage) : 0;
      doc.roundedRect(48, cardY, cw, cardH, 9).fill(COLORS.bgLight);
      doc.roundedRect(48, cardY, cw, cardH, 9).lineWidth(0.8).strokeColor(COLORS.border).stroke();
      doc
        .roundedRect(58, cardY + 12, 5, cardH - 24, 2.5)
        .fill(pctVal >= 75 ? COLORS.violet : COLORS.navyLight);

      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11).text(cat.label, 74, cardY + 12);

      doc
        .fillColor(pctVal >= 75 ? COLORS.emerald : COLORS.violet)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(`${cat.percentageFormatted} — ${cat.bandLabel}`, 74, cardY + 13, {
          width: cw - 38,
          align: 'right',
        });

      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(8.1)
        .text(
          `Acertos: ${cat.correct}   •   Erros: ${cat.incorrect}   •   Em branco: ${cat.unanswered}   •   Total: ${cat.total}`,
          74,
          cardY + 30
        );

      const innerBarW = cw - 42;
      doc.roundedRect(74, cardY + 45, innerBarW, 5, 2.5).fill('#E2E8F0');
      if (pctVal > 0) {
        doc
          .roundedRect(74, cardY + 45, Math.max(4, (innerBarW * pctVal) / 100), 5, 2.5)
          .fill(COLORS.violet);
      }

      doc
        .fillColor(COLORS.slate)
        .font('Helvetica')
        .fontSize(8.8)
        .text(truncateText(cat.analysis, 260), 74, cardY + 57, { width: cw - 42, lineGap: 2.2 });
    });

    // =========================================================================
    // PAGE 5: DESEMPENHO POR DIFICULDADE E VELOCIDADE
    // =========================================================================
    doc.addPage();
    drawPageChrome(doc, 5, 'Dificuldade e Velocidade', data.siteName, reportCode, algoVersion);

    doc.fillColor(COLORS.violet).font('Helvetica-Bold').fontSize(9).text('SEÇÃO 04', 48, 70);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(19)
      .text('Desempenho por Dificuldade e Velocidade', 48, 83);

    // Difficulty Bar Chart Card
    doc.roundedRect(48, 114, cw, 198, 10).fill(COLORS.white);
    doc.roundedRect(48, 114, cw, 198, 10).lineWidth(0.9).strokeColor(COLORS.border).stroke();
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text('Percentual de Acertos por Nível de Dificuldade (1 a 5)', 64, 126);

    drawDifficultyVerticalBarChart(doc, 60, 144, cw - 24, 158, diffLevels);

    // 3 Difficulty Groups Strip (Basic / Intermediate / Advanced)
    const groups = report.difficultyAnalysis?.groups;
    const grpY = 322;
    if (groups) {
      const gList = [groups.basic, groups.intermediate, groups.advanced];
      const gW = (cw - 20) / 3;
      gList.forEach((g, idx) => {
        const gx = 48 + idx * (gW + 10);
        doc.roundedRect(gx, grpY, gW, 48, 7).fill(COLORS.bgLight);
        doc.roundedRect(gx, grpY, gW, 48, 7).lineWidth(0.7).strokeColor(COLORS.border).stroke();
        doc
          .fillColor(COLORS.muted)
          .font('Helvetica-Bold')
          .fontSize(7.3)
          .text(g.label.toUpperCase(), gx + 10, grpY + 9, { width: gW - 20 });
        doc
          .fillColor(COLORS.navy)
          .font('Helvetica-Bold')
          .fontSize(12.5)
          .text(`${g.accuracyFormatted} (${g.correct}/${g.total})`, gx + 10, grpY + 24, {
            width: gW - 20,
          });
      });
    }

    // Difficulty pattern summary
    doc
      .fillColor(report.difficultyAnalysis?.isAtypical ? COLORS.amber : COLORS.slate)
      .font(report.difficultyAnalysis?.isAtypical ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(8.5)
      .text(truncateText(report.difficultyAnalysis?.summary || '', 340), 48, 378, {
        width: cw,
        lineGap: 2.2,
      });

    // Difficulty table
    const tblY = 430;
    doc.roundedRect(48, tblY, cw, 22, 5).fill(COLORS.navy);
    const cols = ['Nível', 'Peso', 'Perguntas', 'Acertos', 'Erros', 'Em branco', 'Aproveitamento'];
    const colXs = [58, 118, 176, 250, 314, 376, 452];
    cols.forEach((h, i) => {
      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(h, colXs[i], tblY + 7);
    });

    diffLevels.forEach((lvl, idx) => {
      const ry = tblY + 24 + idx * 22;
      doc.rect(48, ry, cw, 22).fill(idx % 2 === 0 ? COLORS.bgLight : COLORS.white);
      doc.rect(48, ry, cw, 22).lineWidth(0.4).strokeColor(COLORS.border).stroke();
      const vals = [
        `Nível ${lvl.difficulty}`,
        formatWeightPtBr(lvl.weight),
        String(lvl.total),
        String(lvl.correct),
        String(lvl.incorrect),
        String(lvl.unanswered),
        lvl.percentageFormatted,
      ];
      vals.forEach((v, i) => {
        doc
          .fillColor(i === 6 ? COLORS.violet : COLORS.navyLight)
          .font(i === 0 || i === 6 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.2)
          .text(v, colXs[i], ry + 7);
      });
    });

    // Speed & Pace Analysis Card
    const paceY = 576;
    const isShortPace = speedAnalysis?.key === 'exceptionally_short';
    doc
      .roundedRect(48, paceY, cw, 184, 10)
      .fill(isShortPace ? COLORS.amberSoft : COLORS.bgLight);
    doc
      .roundedRect(48, paceY, cw, 184, 10)
      .lineWidth(0.9)
      .strokeColor(isShortPace ? COLORS.amberBorder : COLORS.border)
      .stroke();

    doc
      .fillColor(isShortPace ? COLORS.amber : COLORS.violet)
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .text(
        `ANÁLISE DE VELOCIDADE DE RESPOSTA (${speedSourceLabel.toUpperCase()})`,
        64,
        paceY + 14,
        { width: cw - 32 }
      );
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(13.5)
      .text(speedLabel, 64, paceY + 29);

    const paceStats = [
      { label: 'Tempo total da sessão', val: speedTotalStr },
      {
        label: speedAnalysis?.isEstimated ? 'Média estimada / resp.' : 'Média / respondida',
        val: speedAvgStr,
      },
      { label: 'Mediana / respondida', val: speedMedianStr },
    ];
    paceStats.forEach((ps, i) => {
      const px = 64 + i * 155;
      doc.roundedRect(px, paceY + 54, 145, 40, 6).fill(COLORS.white);
      doc
        .roundedRect(px, paceY + 54, 145, 40, 6)
        .lineWidth(0.6)
        .strokeColor(COLORS.border)
        .stroke();
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(7.3)
        .text(ps.label, px + 10, paceY + 61);
      doc
        .fillColor(COLORS.navy)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(ps.val, px + 10, paceY + 74);
    });

    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(8.8)
      .text(truncateText(speedSummary, 310), 64, paceY + 106, { width: cw - 32, lineGap: 2.3 });

    doc
      .fillColor(COLORS.muted)
      .font('Helvetica-Oblique')
      .fontSize(7.6)
      .text(
        'Faixas internas heurísticas (não científicas). O tempo de resposta não altera a pontuação ponderada.',
        64,
        paceY + 162
      );

    // =========================================================================
    // PAGE 6: DESTAQUES / RELATIVOS, RECOMENDAÇÕES, CONCLUSÃO E LIMITAÇÕES
    // =========================================================================
    doc.addPage();
    drawPageChrome(doc, 6, 'Recomendações e Conclusão', data.siteName, reportCode, algoVersion);

    const hasObservedStrengths = Boolean(
      report.observedStrengths?.categories && report.observedStrengths.categories.length > 0
    );
    const leftTitle = hasObservedStrengths
      ? 'PONTOS FORTES OBSERVADOS (>= 75%)'
      : 'MELHORES DESEMPENHOS RELATIVOS';
    const leftItems = hasObservedStrengths
      ? report.observedStrengths.categories
      : report.relativeStrengths?.categories || [];
    const leftSummary = hasObservedStrengths
      ? report.observedStrengths.summary
      : report.relativeStrengths?.summary || report.observedStrengths?.summary || '';

    const devAreas = report.developmentAreas;
    const rightItems =
      devAreas?.categories || report.lowestCategories?.categories || report.areasToPractice?.categories || [];
    const rightSummary =
      devAreas?.summary || report.areasToPractice?.summary || '';

    doc.fillColor(COLORS.violet).font('Helvetica-Bold').fontSize(9).text('SEÇÃO 05', 48, 70);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(19)
      .text(
        hasObservedStrengths
          ? 'Pontos Fortes, Recomendações e Conclusão'
          : 'Destaques Relativos, Recomendações e Conclusão',
        48,
        83
      );

    const halfW = (cw - 14) / 2;
    const boxY = 120;
    const boxH = 136;

    // Left Box: Observed Strengths OR Relative Top Performance
    doc
      .roundedRect(48, boxY, halfW, boxH, 10)
      .fill(hasObservedStrengths ? COLORS.emeraldSoft : COLORS.bgLight);
    doc
      .roundedRect(48, boxY, halfW, boxH, 10)
      .lineWidth(0.9)
      .strokeColor(hasObservedStrengths ? '#A7F3D0' : COLORS.border)
      .stroke();
    doc
      .fillColor(hasObservedStrengths ? COLORS.emerald : COLORS.navyLight)
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .text(leftTitle, 62, boxY + 13, { width: halfW - 28 });
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(
        leftItems.length > 0
          ? leftItems
              .map((c: any) => `${c.label} (${c.percentageFormatted || formatPercentPtBr(c.percentage)})`)
              .join(' • ')
          : 'Nenhum destaque isolado nesta tentativa',
        62,
        boxY + 30,
        { width: halfW - 28 }
      );
    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(8.4)
      .text(truncateText(leftSummary, 220), 62, boxY + 60, { width: halfW - 28, lineGap: 2.2 });

    // Right Box: Development / Practice Priority Areas
    const rightBoxX = 48 + halfW + 14;
    doc.roundedRect(rightBoxX, boxY, halfW, boxH, 10).fill(COLORS.violetSoft);
    doc
      .roundedRect(rightBoxX, boxY, halfW, boxH, 10)
      .lineWidth(0.9)
      .strokeColor('#DDD6FE')
      .stroke();
    doc
      .fillColor(COLORS.violetDark)
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .text('ÁREAS PRIORITÁRIAS PARA PRÁTICA', rightBoxX + 14, boxY + 13, {
        width: halfW - 28,
      });
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(
        rightItems.length > 0
          ? rightItems
              .slice(0, 3)
              .map((c: any) => `${c.label} (${c.percentageFormatted || formatPercentPtBr(c.percentage)})`)
              .join(' • ')
          : 'Sem áreas deficitárias identificadas',
        rightBoxX + 14,
        boxY + 30,
        { width: halfW - 28 }
      );
    doc
      .fillColor(COLORS.slate)
      .font('Helvetica')
      .fontSize(8.4)
      .text(truncateText(rightSummary, 220), rightBoxX + 14, boxY + 60, {
        width: halfW - 28,
        lineGap: 2.2,
      });

    // Recommendations
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .text('Recomendações Práticas', 48, 274);

    const recs = (report.recommendations || report.exerciseRecommendations || []).slice(0, 3);
    if (recs.length === 0) {
      doc.roundedRect(48, 298, cw, 54, 8).fill(COLORS.bgLight);
      doc.roundedRect(48, 298, cw, 54, 8).lineWidth(0.7).strokeColor(COLORS.border).stroke();
      doc
        .fillColor(COLORS.slate)
        .font('Helvetica')
        .fontSize(8.8)
        .text(
          'Todas as categorias avaliadas atingiram 100% de acertos nesta tentativa; não há prioridades corretivas identificadas.',
          64,
          316,
          { width: cw - 32 }
        );
    } else {
      recs.forEach((rec: any, idx: number) => {
        const ry = 298 + idx * 66;
        const isQualityRec = rec.type === 'attempt_quality';
        doc
          .roundedRect(48, ry, cw, 58, 8)
          .fill(isQualityRec ? COLORS.amberSoft : COLORS.bgLight);
        doc
          .roundedRect(48, ry, cw, 58, 8)
          .lineWidth(0.7)
          .strokeColor(isQualityRec ? COLORS.amberBorder : COLORS.border)
          .stroke();
        doc
          .roundedRect(58, ry + 10, 4, 38, 2)
          .fill(isQualityRec ? COLORS.amber : COLORS.violet);

        const recHeader =
          rec.percentage !== undefined && rec.percentage !== null
            ? `${rec.label} (${rec.percentageFormatted || formatPercentPtBr(rec.percentage)} neste teste)`
            : rec.label;

        doc
          .fillColor(COLORS.navy)
          .font('Helvetica-Bold')
          .fontSize(9.2)
          .text(recHeader, 72, ry + 9, { width: cw - 36 });
        doc
          .fillColor(COLORS.slate)
          .font('Helvetica')
          .fontSize(8.3)
          .text(truncateText(rec.recommendation, 210), 72, ry + 23, {
            width: cw - 36,
            lineGap: 1.8,
          });
      });
    }

    // Personalized Conclusion Card
    const concY = 508;
    doc.roundedRect(48, concY, cw, 118, 10).fill(COLORS.navy);
    doc
      .fillColor(COLORS.violetLight)
      .font('Helvetica-Bold')
      .fontSize(8.8)
      .text('CONCLUSÃO DA AVALIAÇÃO', 64, concY + 14);
    doc
      .fillColor(COLORS.white)
      .font('Helvetica')
      .fontSize(9.2)
      .text(truncateText(report.conclusion || '', 420), 64, concY + 32, {
        width: cw - 32,
        lineGap: 2.8,
      });

    // Complete Methodological Limitations Box
    const discY = 642;
    doc.roundedRect(48, discY, cw, 120, 8).fill(COLORS.violetSoft);
    doc.roundedRect(48, discY, cw, 120, 8).lineWidth(0.9).strokeColor('#C4B5FD').stroke();
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(8.3)
      .text('LIMITAÇÕES METODOLÓGICAS E AVISO INFORMATIVO', 62, discY + 11);

    const limText =
      Array.isArray(report.methodologicalLimitations) && report.methodologicalLimitations.length > 0
        ? report.methodologicalLimitations.map((item) => `• ${item}`).join('\n')
        : report.disclaimer;

    doc
      .fillColor(COLORS.navyLight)
      .font('Helvetica')
      .fontSize(7.6)
      .text(limText, 62, discY + 25, { width: cw - 28, lineGap: 1.7 });

    doc.end();
  });
}

export async function getOrGenerateReportPdf(
  data: PdfReportData
): Promise<{ filePath: string; cacheHit: boolean }> {
  ensureReportsStorageDir();
  const targetPath = getReportPdfPath(data.reportId);

  if (fs.existsSync(targetPath)) {
    const stat = fs.statSync(targetPath);
    if (stat.size > 1000) {
      return { filePath: targetPath, cacheHit: true };
    }
  }

  const tmpPath = `${targetPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await generatePdfToFile(tmpPath, data);
    fs.renameSync(tmpPath, targetPath);
    return { filePath: targetPath, cacheHit: false };
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup error
    }
    throw err;
  }
}
