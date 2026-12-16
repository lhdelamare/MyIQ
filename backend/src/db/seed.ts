import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { db, setSetting } from './database';
import { runMigrations } from './migrations/migrator';
import { config } from '../config';
import {
  saveBlockStackSvg,
  saveCube3x3Svg,
  saveCubeNetSvg,
  saveMatrix3x3Svg,
  saveMirrorPromptSvg,
  saveOddOneOutBannerSvg,
  savePaperFoldPromptSvg,
  saveSequenceSvg,
  saveTileSvg,
} from './seedSvgRenderer';

type CategoryKey =
  | 'visual_matrix'
  | 'visual_sequence'
  | 'spatial_reasoning'
  | 'numerical_reasoning'
  | 'logical_reasoning';

type QuestionFormat = 'text_text' | 'visual_text' | 'visual_visual';

interface SeedQuestionDef {
  id: string;
  category: CategoryKey;
  difficulty: 1 | 2 | 3 | 4 | 5;
  question_type: QuestionFormat;
  question_text: string;
  question_image: string | null;
  options: Array<{ text: string; image: string | null }>;
  correct_index: number;
  explanation: string;
}

function buildInitial40Questions(): SeedQuestionDef[] {
  return [
    // =========================================================================
    // 1. VISUAL MATRIX (12 original questions — progressive difficulty 1..5)
    // =========================================================================
    {
      id: 'q-vm-01',
      category: 'visual_matrix',
      difficulty: 1,
      question_type: 'visual_visual',
      question_text: 'Qual figura está faltando?',
      question_image: saveMatrix3x3Svg('seed-vm-01-q.svg', [
        { shape: 'circle', color: 'navy' },
        { shape: 'square', color: 'violet' },
        { shape: 'triangle', color: 'navy' },
        { shape: 'square', color: 'violet' },
        { shape: 'triangle', color: 'navy' },
        { shape: 'circle', color: 'navy' },
        { shape: 'triangle', color: 'navy' },
        { shape: 'circle', color: 'navy' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-01-a.svg', { shape: 'circle', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-01-b.svg', { shape: 'square', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-01-c.svg', { shape: 'triangle', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-01-d.svg', { shape: 'diamond', color: 'violet' }) },
      ],
      correct_index: 1,
      explanation: 'Cada linha contém exatamente um círculo, um quadrado violeta e um triângulo. Falta o quadrado violeta.',
    },
    {
      id: 'q-vm-02',
      category: 'visual_matrix',
      difficulty: 1,
      question_type: 'visual_visual',
      question_text: 'Complete a matriz.',
      question_image: saveMatrix3x3Svg('seed-vm-02-q.svg', [
        { shape: 'circle', color: 'navy' },
        { shape: 'diamond', color: 'navy' },
        { shape: 'square', color: 'navy' },
        { shape: 'circle', color: 'violet' },
        { shape: 'diamond', color: 'violet' },
        { shape: 'square', color: 'violet' },
        { shape: 'circle', color: 'slate' },
        { shape: 'diamond', color: 'slate' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-02-a.svg', { shape: 'square', color: 'slate' }) },
        { text: '', image: saveTileSvg('seed-vm-02-b.svg', { shape: 'square', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-02-c.svg', { shape: 'circle', color: 'slate' }) },
        { text: '', image: saveTileSvg('seed-vm-02-d.svg', { shape: 'diamond', color: 'navy' }) },
      ],
      correct_index: 0,
      explanation: 'A forma é definida pela coluna (3ª coluna = quadrado) e a cor pela linha (3ª linha = cinza-ardósia).',
    },
    {
      id: 'q-vm-03',
      category: 'visual_matrix',
      difficulty: 2,
      question_type: 'visual_visual',
      question_text: 'Qual figura está faltando?',
      question_image: saveMatrix3x3Svg('seed-vm-03-q.svg', [
        { shape: 'dots', count: 1, color: 'violet' },
        { shape: 'dots', count: 2, color: 'violet' },
        { shape: 'dots', count: 3, color: 'violet' },
        { shape: 'dots', count: 2, color: 'navy' },
        { shape: 'dots', count: 3, color: 'navy' },
        { shape: 'dots', count: 4, color: 'navy' },
        { shape: 'dots', count: 3, color: 'violet' },
        { shape: 'dots', count: 4, color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-03-a.svg', { shape: 'dots', count: 3, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-03-b.svg', { shape: 'dots', count: 4, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-03-c.svg', { shape: 'dots', count: 5, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-03-d.svg', { shape: 'dots', count: 6, color: 'violet' }) },
      ],
      correct_index: 2,
      explanation: 'Cada linha e cada coluna somam +1 ponto a cada passo: 3, 4 e 5 pontos.',
    },
    {
      id: 'q-vm-04',
      category: 'visual_matrix',
      difficulty: 2,
      question_type: 'visual_visual',
      question_text: 'Complete a matriz.',
      question_image: saveMatrix3x3Svg('seed-vm-04-q.svg', [
        { shape: 'circle', fill: 'outline', color: 'navy' },
        { shape: 'circle', fill: 'striped', color: 'violet' },
        { shape: 'circle', fill: 'solid', color: 'violet' },
        { shape: 'square', fill: 'outline', color: 'navy' },
        { shape: 'square', fill: 'striped', color: 'violet' },
        { shape: 'square', fill: 'solid', color: 'violet' },
        { shape: 'diamond', fill: 'outline', color: 'navy' },
        { shape: 'diamond', fill: 'striped', color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-04-a.svg', { shape: 'diamond', fill: 'outline', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-04-b.svg', { shape: 'square', fill: 'solid', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-04-c.svg', { shape: 'diamond', fill: 'striped', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-04-d.svg', { shape: 'diamond', fill: 'solid', color: 'violet' }) },
      ],
      correct_index: 3,
      explanation: 'A 3ª linha usa losangos e a 3ª coluna usa preenchimento sólido violeta.',
    },
    {
      id: 'q-vm-05',
      category: 'visual_matrix',
      difficulty: 2,
      question_type: 'visual_visual',
      question_text: 'Qual figura está faltando?',
      question_image: saveMatrix3x3Svg('seed-vm-05-q.svg', [
        { shape: 'arrow', rotation: 0, color: 'violet' },
        { shape: 'arrow', rotation: 90, color: 'violet' },
        { shape: 'arrow', rotation: 180, color: 'violet' },
        { shape: 'arrow', rotation: 90, color: 'navy' },
        { shape: 'arrow', rotation: 180, color: 'navy' },
        { shape: 'arrow', rotation: 270, color: 'navy' },
        { shape: 'arrow', rotation: 180, color: 'violet' },
        { shape: 'arrow', rotation: 270, color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-05-a.svg', { shape: 'arrow', rotation: 0, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-05-b.svg', { shape: 'arrow', rotation: 90, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-05-c.svg', { shape: 'arrow', rotation: 180, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-05-d.svg', { shape: 'arrow', rotation: 270, color: 'violet' }) },
      ],
      correct_index: 0,
      explanation: 'A seta gira 90° no sentido horário a cada coluna: 180°, 270° e retorna a 0° (para cima).',
    },
    {
      id: 'q-vm-06',
      category: 'visual_matrix',
      difficulty: 3,
      question_type: 'visual_visual',
      question_text: 'Complete a matriz.',
      question_image: saveMatrix3x3Svg('seed-vm-06-q.svg', [
        { shape: 'bars', count: 1, orientation: 'vertical', color: 'navy' },
        { shape: 'bars', count: 1, orientation: 'diagonal', color: 'navy' },
        { shape: 'bars', count: 1, orientation: 'horizontal', color: 'navy' },
        { shape: 'bars', count: 2, orientation: 'vertical', color: 'violet' },
        { shape: 'bars', count: 2, orientation: 'diagonal', color: 'violet' },
        { shape: 'bars', count: 2, orientation: 'horizontal', color: 'violet' },
        { shape: 'bars', count: 3, orientation: 'vertical', color: 'navy' },
        { shape: 'bars', count: 3, orientation: 'diagonal', color: 'navy' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-06-a.svg', { shape: 'bars', count: 3, orientation: 'vertical', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-06-b.svg', { shape: 'bars', count: 3, orientation: 'horizontal', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-06-c.svg', { shape: 'bars', count: 2, orientation: 'horizontal', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-06-d.svg', { shape: 'bars', count: 3, orientation: 'diagonal', color: 'navy' }) },
      ],
      correct_index: 1,
      explanation: 'A linha define o número de barras (3) e a coluna define a orientação (horizontal).',
    },
    {
      id: 'q-vm-07',
      category: 'visual_matrix',
      difficulty: 3,
      question_type: 'visual_visual',
      question_text: 'Qual figura está faltando?',
      question_image: saveMatrix3x3Svg('seed-vm-07-q.svg', [
        { shape: 'circle', scale: 0.55, color: 'violet' },
        { shape: 'circle', scale: 0.8, color: 'violet' },
        { shape: 'circle', scale: 1.05, color: 'violet' },
        { shape: 'triangle', scale: 0.55, color: 'navy' },
        { shape: 'triangle', scale: 0.8, color: 'navy' },
        { shape: 'triangle', scale: 1.05, color: 'navy' },
        { shape: 'hexagon', scale: 0.55, color: 'violet' },
        { shape: 'hexagon', scale: 0.8, color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-07-a.svg', { shape: 'hexagon', scale: 0.55, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-07-b.svg', { shape: 'triangle', scale: 1.05, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-07-c.svg', { shape: 'hexagon', scale: 1.05, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-07-d.svg', { shape: 'hexagon', scale: 0.8, color: 'navy' }) },
      ],
      correct_index: 2,
      explanation: 'Cada linha mantém a mesma forma e aumenta o tamanho da esquerda para a direita. Falta o hexágono grande.',
    },
    {
      id: 'q-vm-08',
      category: 'visual_matrix',
      difficulty: 3,
      question_type: 'visual_visual',
      question_text: 'Complete a matriz.',
      question_image: saveMatrix3x3Svg('seed-vm-08-q.svg', [
        { shape: 'quad_dots', quads: ['TL'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['BR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TR'], color: 'navy' },
        { shape: 'quad_dots', quads: ['BR'], color: 'navy' },
        { shape: 'quad_dots', quads: ['BL'], color: 'navy' },
        { shape: 'quad_dots', quads: ['BR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['BL'], color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-08-a.svg', { shape: 'quad_dots', quads: ['TL'], color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-08-b.svg', { shape: 'quad_dots', quads: ['TR'], color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-08-c.svg', { shape: 'quad_dots', quads: ['BR'], color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-08-d.svg', { shape: 'quad_dots', quads: ['BL'], color: 'violet' }) },
      ],
      correct_index: 0,
      explanation: 'O ponto avança um quadrante no sentido horário a cada coluna: inferior-direito → inferior-esquerdo → superior-esquerdo.',
    },
    {
      id: 'q-vm-09',
      category: 'visual_matrix',
      difficulty: 4,
      question_type: 'visual_visual',
      question_text: 'Qual figura está faltando?',
      question_image: saveMatrix3x3Svg('seed-vm-09-q.svg', [
        { shape: 'vbar', color: 'navy' },
        { shape: 'hbar', color: 'navy' },
        { shape: 'cross', color: 'navy' },
        { shape: 'ring', color: 'violet' },
        { shape: 'dot', color: 'violet' },
        { shape: 'bullseye', color: 'violet' },
        { shape: 'square', fill: 'outline', color: 'navy' },
        { shape: 'cross', color: 'navy' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-09-a.svg', { shape: 'square_dot', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-09-b.svg', { shape: 'circle_cross', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-09-c.svg', { shape: 'square_cross', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-09-d.svg', { shape: 'cross', color: 'violet' }) },
      ],
      correct_index: 2,
      explanation: 'A 3ª coluna resulta da sobreposição visual da 1ª com a 2ª coluna: quadrado vazado + cruz.',
    },
    {
      id: 'q-vm-10',
      category: 'visual_matrix',
      difficulty: 4,
      question_type: 'visual_visual',
      question_text: 'Complete a matriz.',
      question_image: saveMatrix3x3Svg('seed-vm-10-q.svg', [
        { shape: 'circle', fill: 'solid', color: 'violet' },
        { shape: 'square', fill: 'outline', color: 'navy' },
        { shape: 'triangle', fill: 'striped', color: 'violet' },
        { shape: 'square', fill: 'striped', color: 'violet' },
        { shape: 'triangle', fill: 'solid', color: 'violet' },
        { shape: 'circle', fill: 'outline', color: 'navy' },
        { shape: 'triangle', fill: 'outline', color: 'navy' },
        { shape: 'circle', fill: 'striped', color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-10-a.svg', { shape: 'square', fill: 'outline', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-10-b.svg', { shape: 'square', fill: 'solid', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-10-c.svg', { shape: 'square', fill: 'striped', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-10-d.svg', { shape: 'triangle', fill: 'solid', color: 'violet' }) },
      ],
      correct_index: 1,
      explanation: 'Cada linha e coluna apresenta uma vez cada forma (círculo, quadrado, triângulo) e cada preenchimento (sólido, contorno, listrado). Falta o quadrado sólido.',
    },
    {
      id: 'q-vm-11',
      category: 'visual_matrix',
      difficulty: 5,
      question_type: 'visual_visual',
      question_text: 'Qual figura está faltando?',
      question_image: saveMatrix3x3Svg('seed-vm-11-q.svg', [
        { shape: 'quad_dots', quads: ['TL', 'TR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TR', 'BR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TL', 'BR'], color: 'navy' },
        { shape: 'quad_dots', quads: ['TL', 'BL'], color: 'violet' },
        { shape: 'quad_dots', quads: ['BL', 'BR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TL', 'BR'], color: 'navy' },
        { shape: 'quad_dots', quads: ['TL', 'TR', 'BL'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TL', 'BR'], color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-11-a.svg', { shape: 'quad_dots', quads: ['TL', 'TR', 'BR'], color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-11-b.svg', { shape: 'quad_dots', quads: ['TR', 'BL'], color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-11-c.svg', { shape: 'quad_dots', quads: ['TR', 'BL', 'BR'], color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vm-11-d.svg', { shape: 'quad_dots', quads: ['TL', 'BL', 'BR'], color: 'navy' }) },
      ],
      correct_index: 2,
      explanation: 'Regra XOR: a 3ª coluna mantém apenas os pontos que aparecem em uma das duas primeiras colunas, removendo os repetidos (TL se cancela, restando TR, BL e BR).',
    },
    {
      id: 'q-vm-12',
      category: 'visual_matrix',
      difficulty: 5,
      question_type: 'visual_visual',
      question_text: 'Complete a matriz.',
      question_image: saveMatrix3x3Svg('seed-vm-12-q.svg', [
        { shape: 'tri_dots', rotation: 0, count: 1, color: 'violet' },
        { shape: 'tri_dots', rotation: 90, count: 1, color: 'violet' },
        { shape: 'tri_dots', rotation: 180, count: 1, color: 'violet' },
        { shape: 'tri_dots', rotation: 90, count: 2, color: 'violet' },
        { shape: 'tri_dots', rotation: 180, count: 2, color: 'violet' },
        { shape: 'tri_dots', rotation: 270, count: 2, color: 'violet' },
        { shape: 'tri_dots', rotation: 180, count: 3, color: 'violet' },
        { shape: 'tri_dots', rotation: 270, count: 3, color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vm-12-a.svg', { shape: 'tri_dots', rotation: 0, count: 2, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-12-b.svg', { shape: 'tri_dots', rotation: 90, count: 3, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-12-c.svg', { shape: 'tri_dots', rotation: 180, count: 3, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vm-12-d.svg', { shape: 'tri_dots', rotation: 0, count: 3, color: 'violet' }) },
      ],
      correct_index: 3,
      explanation: 'O triângulo gira +90° por coluna (180° → 270° → 0°) e a linha define a quantidade de pontos na base (3 pontos).',
    },

    // =========================================================================
    // 2. VISUAL SEQUENCE (8 original questions — progressive difficulty 1..5)
    // =========================================================================
    {
      id: 'q-vs-01',
      category: 'visual_sequence',
      difficulty: 1,
      question_type: 'visual_visual',
      question_text: 'Qual é a próxima figura?',
      question_image: saveSequenceSvg('seed-vs-01-q.svg', [
        { shape: 'triangle', rotation: 0, color: 'violet' },
        { shape: 'triangle', rotation: 90, color: 'violet' },
        { shape: 'triangle', rotation: 180, color: 'violet' },
        { shape: 'triangle', rotation: 270, color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-01-a.svg', { shape: 'triangle', rotation: 0, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-01-b.svg', { shape: 'triangle', rotation: 90, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-01-c.svg', { shape: 'triangle', rotation: 180, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-01-d.svg', { shape: 'triangle', rotation: 270, color: 'violet' }) },
      ],
      correct_index: 0,
      explanation: 'O triângulo gira 90° no sentido horário em cada quadro, completando a volta em 0°.',
    },
    {
      id: 'q-vs-02',
      category: 'visual_sequence',
      difficulty: 1,
      question_type: 'visual_visual',
      question_text: 'Complete a sequência.',
      question_image: saveSequenceSvg('seed-vs-02-q.svg', [
        { shape: 'circle', fill: 'solid', color: 'violet' },
        { shape: 'square', fill: 'outline', color: 'navy' },
        { shape: 'circle', fill: 'solid', color: 'violet' },
        { shape: 'square', fill: 'outline', color: 'navy' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-02-a.svg', { shape: 'circle', fill: 'outline', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-02-b.svg', { shape: 'circle', fill: 'solid', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-02-c.svg', { shape: 'square', fill: 'solid', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-02-d.svg', { shape: 'square', fill: 'outline', color: 'navy' }) },
      ],
      correct_index: 1,
      explanation: 'Alternância direta entre círculo preenchido violeta e quadrado vazado azul-escuro.',
    },
    {
      id: 'q-vs-03',
      category: 'visual_sequence',
      difficulty: 2,
      question_type: 'visual_visual',
      question_text: 'Qual é a próxima figura?',
      question_image: saveSequenceSvg('seed-vs-03-q.svg', [
        { shape: 'dots', count: 1, color: 'navy' },
        { shape: 'dots', count: 2, color: 'navy' },
        { shape: 'dots', count: 3, color: 'navy' },
        { shape: 'dots', count: 4, color: 'navy' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-03-a.svg', { shape: 'dots', count: 3, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-03-b.svg', { shape: 'dots', count: 4, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-03-c.svg', { shape: 'dots', count: 5, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-03-d.svg', { shape: 'dots', count: 6, color: 'navy' }) },
      ],
      correct_index: 2,
      explanation: 'Cada etapa adiciona exatamente +1 ponto à anterior: 1, 2, 3, 4 e 5.',
    },
    {
      id: 'q-vs-04',
      category: 'visual_sequence',
      difficulty: 2,
      question_type: 'visual_visual',
      question_text: 'Complete a sequência.',
      question_image: saveSequenceSvg('seed-vs-04-q.svg', [
        { shape: 'quad_dots', quads: ['TL'], color: 'violet' },
        { shape: 'quad_dots', quads: ['TR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['BR'], color: 'violet' },
        { shape: 'quad_dots', quads: ['BL'], color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-04-a.svg', { shape: 'quad_dots', quads: ['TR'], color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-04-b.svg', { shape: 'quad_dots', quads: ['BR'], color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-04-c.svg', { shape: 'quad_dots', quads: ['BL'], color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-04-d.svg', { shape: 'quad_dots', quads: ['TL'], color: 'violet' }) },
      ],
      correct_index: 3,
      explanation: 'O ponto percorre os quatro quadrantes no sentido horário e retorna ao quadrante superior-esquerdo.',
    },
    {
      id: 'q-vs-05',
      category: 'visual_sequence',
      difficulty: 3,
      question_type: 'visual_visual',
      question_text: 'Qual é a próxima figura?',
      question_image: saveSequenceSvg('seed-vs-05-q.svg', [
        { shape: 'arrow', rotation: 0, color: 'navy' },
        { shape: 'arrow', rotation: 45, color: 'navy' },
        { shape: 'arrow', rotation: 90, color: 'navy' },
        { shape: 'arrow', rotation: 135, color: 'navy' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-05-a.svg', { shape: 'arrow', rotation: 180, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-05-b.svg', { shape: 'arrow', rotation: 225, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-05-c.svg', { shape: 'arrow', rotation: 90, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-05-d.svg', { shape: 'arrow', rotation: 0, color: 'navy' }) },
      ],
      correct_index: 0,
      explanation: 'A seta gira 45° no sentido horário a cada etapa (0°, 45°, 90°, 135° → 180°).',
    },
    {
      id: 'q-vs-06',
      category: 'visual_sequence',
      difficulty: 3,
      question_type: 'visual_visual',
      question_text: 'Complete a sequência.',
      question_image: saveSequenceSvg('seed-vs-06-q.svg', [
        { shape: 'circle', fill: 'solid', color: 'violet' },
        { shape: 'square', fill: 'outline', color: 'violet' },
        { shape: 'triangle', fill: 'solid', color: 'violet' },
        { shape: 'circle', fill: 'outline', color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-06-a.svg', { shape: 'square', fill: 'outline', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-06-b.svg', { shape: 'square', fill: 'solid', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-06-c.svg', { shape: 'triangle', fill: 'solid', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-06-d.svg', { shape: 'circle', fill: 'solid', color: 'violet' }) },
      ],
      correct_index: 1,
      explanation: 'A forma repete o ciclo de 3 (círculo, quadrado, triângulo → quadrado) enquanto o preenchimento alterna (sólido, contorno → sólido).',
    },
    {
      id: 'q-vs-07',
      category: 'visual_sequence',
      difficulty: 4,
      question_type: 'visual_visual',
      question_text: 'Qual é a próxima figura?',
      question_image: saveSequenceSvg('seed-vs-07-q.svg', [
        { shape: 'clock', hour: 12, minute: 0 },
        { shape: 'clock', hour: 2, minute: 0 },
        { shape: 'clock', hour: 4, minute: 0 },
        { shape: 'clock', hour: 6, minute: 0 },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-07-a.svg', { shape: 'clock', hour: 7, minute: 0 }) },
        { text: '', image: saveTileSvg('seed-vs-07-b.svg', { shape: 'clock', hour: 9, minute: 0 }) },
        { text: '', image: saveTileSvg('seed-vs-07-c.svg', { shape: 'clock', hour: 8, minute: 0 }) },
        { text: '', image: saveTileSvg('seed-vs-07-d.svg', { shape: 'clock', hour: 10, minute: 0 }) },
      ],
      correct_index: 2,
      explanation: 'O ponteiro das horas avança 2 horas a cada quadro: 12h, 2h, 4h, 6h e 8h.',
    },
    {
      id: 'q-vs-08',
      category: 'visual_sequence',
      difficulty: 5,
      question_type: 'visual_visual',
      question_text: 'Complete a sequência.',
      question_image: saveSequenceSvg('seed-vs-08-q.svg', [
        { shape: 'lshape', rotation: 0, fill: 'solid', color: 'navy' },
        { shape: 'lshape', rotation: 90, fill: 'outline', color: 'violet' },
        { shape: 'lshape', rotation: 180, fill: 'solid', color: 'navy' },
        { shape: 'lshape', rotation: 270, fill: 'outline', color: 'violet' },
        { questionMark: true },
      ]),
      options: [
        { text: '', image: saveTileSvg('seed-vs-08-a.svg', { shape: 'lshape', rotation: 0, fill: 'outline', color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-vs-08-b.svg', { shape: 'lshape', rotation: 90, fill: 'solid', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-08-c.svg', { shape: 'lshape', rotation: 180, fill: 'solid', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-vs-08-d.svg', { shape: 'lshape', rotation: 0, fill: 'solid', color: 'navy' }) },
      ],
      correct_index: 3,
      explanation: 'A figura gira +90° por etapa e alterna entre azul-escuro sólido e violeta vazado, retornando a 0° azul-escuro sólido.',
    },

    // =========================================================================
    // 3. SPATIAL REASONING (8 original questions — 4 visual_visual + 4 visual_text)
    // =========================================================================
    {
      id: 'q-sr-01',
      category: 'spatial_reasoning',
      difficulty: 1,
      question_type: 'visual_visual',
      question_text: 'Qual figura resulta da rotação de 90° no sentido horário?',
      question_image: saveTileSvg('seed-sr-01-q.svg', { shape: 'lshape', rotation: 0, color: 'violet' }),
      options: [
        { text: '', image: saveTileSvg('seed-sr-01-a.svg', { shape: 'lshape', rotation: 90, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-sr-01-b.svg', { shape: 'lshape', rotation: 180, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-sr-01-c.svg', { shape: 'lshape', rotation: 270, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-sr-01-d.svg', { shape: 'lshape', flipX: true, color: 'violet' }) },
      ],
      correct_index: 0,
      explanation: 'Ao girar o "L" 90° no sentido horário, a haste vertical fica na parte superior horizontal e a base aponta para baixo à esquerda.',
    },
    {
      id: 'q-sr-02',
      category: 'spatial_reasoning',
      difficulty: 1,
      question_type: 'visual_text',
      question_text: 'Qual é o menor ângulo entre os ponteiros?',
      question_image: saveTileSvg('seed-sr-02-q.svg', { shape: 'clock', hour: 3, minute: 0 }),
      options: [
        { text: '60°', image: null },
        { text: '90°', image: null },
        { text: '120°', image: null },
        { text: '45°', image: null },
      ],
      correct_index: 1,
      explanation: 'Cada intervalo de hora corresponde a 30° (360° ÷ 12). Às 03:00 há 3 intervalos = 90°.',
    },
    {
      id: 'q-sr-03',
      category: 'spatial_reasoning',
      difficulty: 2,
      question_type: 'visual_visual',
      question_text: 'Qual figura representa o espelhamento horizontal?',
      question_image: saveMirrorPromptSvg('seed-sr-03-q.svg', { shape: 'flag', color: 'navy' }),
      options: [
        { text: '', image: saveTileSvg('seed-sr-03-a.svg', { shape: 'flag', color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-sr-03-b.svg', { shape: 'flag', flipY: true, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-sr-03-c.svg', { shape: 'flag', flipX: true, color: 'navy' }) },
        { text: '', image: saveTileSvg('seed-sr-03-d.svg', { shape: 'flag', rotation: 90, color: 'navy' }) },
      ],
      correct_index: 2,
      explanation: 'No espelhamento horizontal sobre o eixo vertical, o mastro passa para a direita e a bandeira aponta para a esquerda.',
    },
    {
      id: 'q-sr-04',
      category: 'spatial_reasoning',
      difficulty: 2,
      question_type: 'visual_text',
      question_text: 'O cubo pintado foi cortado em 27 cubinhos. Quantos ficam sem tinta?',
      question_image: saveCube3x3Svg('seed-sr-04-q.svg'),
      options: [
        { text: '1 cubinho', image: null },
        { text: '3 cubinhos', image: null },
        { text: '6 cubinhos', image: null },
        { text: '9 cubinhos', image: null },
      ],
      correct_index: 0,
      explanation: 'Apenas o cubinho exatamente no miolo central (1×1×1) não possui nenhuma face voltada para o exterior.',
    },
    {
      id: 'q-sr-05',
      category: 'spatial_reasoning',
      difficulty: 3,
      question_type: 'visual_visual',
      question_text: 'Qual figura é diferente?',
      question_image: saveOddOneOutBannerSvg('seed-sr-05-q.svg'),
      options: [
        { text: '', image: saveTileSvg('seed-sr-05-a.svg', { shape: 'fshape', rotation: 0, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-sr-05-b.svg', { shape: 'fshape', rotation: 90, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-sr-05-c.svg', { shape: 'fshape', rotation: 180, color: 'violet' }) },
        { text: '', image: saveTileSvg('seed-sr-05-d.svg', { shape: 'fshape', flipX: true, color: 'violet' }) },
      ],
      correct_index: 3,
      explanation: 'As alternativas A, B e C são apenas rotações da mesma letra "F", enquanto D foi espelhada.',
    },
    {
      id: 'q-sr-06',
      category: 'spatial_reasoning',
      difficulty: 3,
      question_type: 'visual_text',
      question_text: 'Quantos cubos formam o bloco abaixo?',
      question_image: saveBlockStackSvg('seed-sr-06-q.svg'),
      options: [
        { text: '6 cubos', image: null },
        { text: '7 cubos', image: null },
        { text: '8 cubos', image: null },
        { text: '9 cubos', image: null },
      ],
      correct_index: 2,
      explanation: 'A base tem 3×2 = 6 cubos e a camada superior possui 2 cubos apoiados, totalizando 8 cubos.',
    },
    {
      id: 'q-sr-07',
      category: 'spatial_reasoning',
      difficulty: 4,
      question_type: 'visual_visual',
      question_text: 'Como fica a folha após o corte e abertura?',
      question_image: savePaperFoldPromptSvg('seed-sr-07-q.svg'),
      options: [
        { text: '', image: saveTileSvg('seed-sr-07-a.svg', { shape: 'paper_fold', cutVariant: 'edge_notches' }) },
        { text: '', image: saveTileSvg('seed-sr-07-b.svg', { shape: 'paper_fold', cutVariant: 'center_circle' }) },
        { text: '', image: saveTileSvg('seed-sr-07-c.svg', { shape: 'paper_fold', cutVariant: 'diamond_hole' }) },
        { text: '', image: saveTileSvg('seed-sr-07-d.svg', { shape: 'paper_fold', cutVariant: 'corner_holes' }) },
      ],
      correct_index: 1,
      explanation: 'Um semicírculo cortado exatamente sobre a dobra central forma um círculo completo no centro ao abrir a folha.',
    },
    {
      id: 'q-sr-08',
      category: 'spatial_reasoning',
      difficulty: 5,
      question_type: 'visual_text',
      question_text: 'Ao montar o cubo, qual face fica oposta à face A?',
      question_image: saveCubeNetSvg('seed-sr-08-q.svg'),
      options: [
        { text: 'Face B', image: null },
        { text: 'Face D', image: null },
        { text: 'Face E', image: null },
        { text: 'Face F', image: null },
      ],
      correct_index: 2,
      explanation: 'Usando C como base, A e E dobram-se verticalmente em lados opostos; F fecha o topo oposto a C.',
    },

    // =========================================================================
    // 4. NUMERICAL REASONING (6 original questions — text_text, difficulty 1..5)
    // =========================================================================
    {
      id: 'q-nr-01',
      category: 'numerical_reasoning',
      difficulty: 1,
      question_type: 'text_text',
      question_text: 'Complete a sequência: 5, 11, 17, 23, ?',
      question_image: null,
      options: [
        { text: '27', image: null },
        { text: '29', image: null },
        { text: '30', image: null },
        { text: '31', image: null },
      ],
      correct_index: 1,
      explanation: 'Progressão aritmética com soma constante de +6 (23 + 6 = 29).',
    },
    {
      id: 'q-nr-02',
      category: 'numerical_reasoning',
      difficulty: 2,
      question_type: 'text_text',
      question_text: 'Complete a sequência: 3, 6, 12, 24, 48, ?',
      question_image: null,
      options: [
        { text: '72', image: null },
        { text: '84', image: null },
        { text: '96', image: null },
        { text: '108', image: null },
      ],
      correct_index: 2,
      explanation: 'Cada termo equivale ao dobro do anterior (48 × 2 = 96).',
    },
    {
      id: 'q-nr-03',
      category: 'numerical_reasoning',
      difficulty: 2,
      question_type: 'text_text',
      question_text: 'Complete a sequência: 2, 5, 10, 17, 26, ?',
      question_image: null,
      options: [
        { text: '37', image: null },
        { text: '35', image: null },
        { text: '36', image: null },
        { text: '39', image: null },
      ],
      correct_index: 0,
      explanation: 'As diferenças aumentam em ímpares consecutivos: +3, +5, +7, +9 e +11 (26 + 11 = 37).',
    },
    {
      id: 'q-nr-04',
      category: 'numerical_reasoning',
      difficulty: 3,
      question_type: 'text_text',
      question_text: 'Complete a sequência: 1, 1, 2, 3, 5, 8, 13, ?',
      question_image: null,
      options: [
        { text: '18', image: null },
        { text: '19', image: null },
        { text: '20', image: null },
        { text: '21', image: null },
      ],
      correct_index: 3,
      explanation: 'Cada termo é a soma dos dois anteriores (8 + 13 = 21).',
    },
    {
      id: 'q-nr-05',
      category: 'numerical_reasoning',
      difficulty: 4,
      question_type: 'text_text',
      question_text: 'Complete a sequência: 80, 10, 70, 15, 60, 20, ?',
      question_image: null,
      options: [
        { text: '25', image: null },
        { text: '45', image: null },
        { text: '50', image: null },
        { text: '55', image: null },
      ],
      correct_index: 2,
      explanation: 'Duas séries intercaladas: ímpares diminuem 10 (80, 70, 60, 50) e pares aumentam 5 (10, 15, 20).',
    },
    {
      id: 'q-nr-06',
      category: 'numerical_reasoning',
      difficulty: 5,
      question_type: 'text_text',
      question_text: 'Complete a sequência: 2, 6, 15, 31, 56, ?',
      question_image: null,
      options: [
        { text: '81', image: null },
        { text: '88', image: null },
        { text: '92', image: null },
        { text: '96', image: null },
      ],
      correct_index: 2,
      explanation: 'As diferenças são quadrados perfeitos: +4 (2²), +9 (3²), +16 (4²), +25 (5²) e +36 (6²), resultando em 56 + 36 = 92.',
    },

    // =========================================================================
    // 5. LOGICAL REASONING (6 original questions — text_text, difficulty 1..5)
    // =========================================================================
    {
      id: 'q-lr-01',
      category: 'logical_reasoning',
      difficulty: 1,
      question_type: 'text_text',
      question_text: 'Todo analista usa planilhas. Ana é analista. Logo:',
      question_image: null,
      options: [
        { text: 'Ana usa planilhas.', image: null },
        { text: 'Apenas analistas usam planilhas.', image: null },
        { text: 'Quem usa planilhas é analista.', image: null },
        { text: 'Ana lidera os analistas.', image: null },
      ],
      correct_index: 0,
      explanation: 'Por dedução direta (silogismo), se todo elemento de A tem B e Ana pertence a A, então Ana possui B.',
    },
    {
      id: 'q-lr-02',
      category: 'logical_reasoning',
      difficulty: 2,
      question_type: 'text_text',
      question_text: 'Lucas chegou antes de Marina. Pedro chegou após Marina e antes de Sofia. Quem foi o 2º?',
      question_image: null,
      options: [
        { text: 'Lucas', image: null },
        { text: 'Marina', image: null },
        { text: 'Pedro', image: null },
        { text: 'Sofia', image: null },
      ],
      correct_index: 1,
      explanation: 'A ordem exata de chegada é: 1º Lucas, 2º Marina, 3º Pedro e 4º Sofia.',
    },
    {
      id: 'q-lr-03',
      category: 'logical_reasoning',
      difficulty: 2,
      question_type: 'text_text',
      question_text: 'LIVRO está para BIBLIOTECA assim como QUADRO está para:',
      question_image: null,
      options: [
        { text: 'Pincel', image: null },
        { text: 'Moldura', image: null },
        { text: 'Galeria', image: null },
        { text: 'Pintor', image: null },
      ],
      correct_index: 2,
      explanation: 'Relação de objeto para o espaço onde é reunido e exposto: livros na biblioteca; quadros na galeria.',
    },
    {
      id: 'q-lr-04',
      category: 'logical_reasoning',
      difficulty: 3,
      question_type: 'text_text',
      question_text: 'Se chover, o evento muda de sala. O evento não mudou de sala. Logo:',
      question_image: null,
      options: [
        { text: 'Choveu pouco.', image: null },
        { text: 'A sala estava ocupada.', image: null },
        { text: 'O evento foi cancelado.', image: null },
        { text: 'Não choveu.', image: null },
      ],
      correct_index: 3,
      explanation: 'Pela regra Modus Tollens (Se P então Q; não Q → logo, não P), conclui-se que não choveu.',
    },
    {
      id: 'q-lr-05',
      category: 'logical_reasoning',
      difficulty: 4,
      question_type: 'text_text',
      question_text: '5 pessoas se cumprimentam uma única vez entre si. Quantos cumprimentos ocorrem?',
      question_image: null,
      options: [
        { text: '8 cumprimentos', image: null },
        { text: '10 cumprimentos', image: null },
        { text: '12 cumprimentos', image: null },
        { text: '20 cumprimentos', image: null },
      ],
      correct_index: 1,
      explanation: 'Combinação simples C(5,2) = (5 × 4) ÷ 2 = 10 cumprimentos únicos.',
    },
    {
      id: 'q-lr-06',
      category: 'logical_reasoning',
      difficulty: 5,
      question_type: 'text_text',
      question_text: 'Três caixas têm rótulos errados: Maçãs, Laranjas e Mistas. De qual tirar 1 fruta para identificar todas?',
      question_image: null,
      options: [
        { text: 'Da caixa "Maçãs"', image: null },
        { text: 'Da caixa "Laranjas"', image: null },
        { text: 'Da caixa "Mistas"', image: null },
        { text: 'Não é possível identificar', image: null },
      ],
      correct_index: 2,
      explanation: 'Como o rótulo "Mistas" está errado, essa caixa só pode conter um único tipo de fruta; retirar 1 fruta dela define todas as três.',
    },
  ];
}

export async function runSeed(): Promise<void> {
  runMigrations();

  const defaultSettings: Record<string, string> = {
    site_name: 'IQ Test',
    site_logo: '/logo.png',
    support_email: 'suporte@cogniva.com.br',
    report_price: '29.90',
    report_original_price: '59.90',
    test_duration_minutes: '25',
    questions_per_test: '40',
    asaas_env: config.asaas.env,
    asaas_api_key: config.asaas.apiKey,
    asaas_webhook_token: config.asaas.webhookToken,
  };

  const checkSetting = db.prepare('SELECT key FROM settings WHERE key = ?');
  for (const [key, value] of Object.entries(defaultSettings)) {
    if (!checkSetting.get(key)) {
      setSetting(key, value);
    }
  }

  // Ensure initial admin account exists ONLY if no admin exists yet
  // In production, never auto-create fallback default credentials — require explicit ADMIN_EMAIL/ADMIN_PASSWORD or `npm run create-admin`
  const anyExistingAdmin = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get();

  const hasExplicitAdminEnv = Boolean(
    process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim()
  );

  if (!anyExistingAdmin && (!config.isProd || hasExplicitAdminEnv)) {
    const passwordHash = await bcrypt.hash(config.adminSeed.password, 12);
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, age, role, active)
       VALUES (?, ?, ?, ?, ?, 'admin', 1)`
    ).run(
      crypto.randomUUID(),
      config.adminSeed.name,
      config.adminSeed.email.toLowerCase(),
      passwordHash,
      config.adminSeed.age
    );
    console.log(`[Seed] Administrador criado: ${config.adminSeed.email}`);
  }

  // Ensure demo user exists in development
  if (!config.isProd) {
    const demoEmail = 'demo@cogniva.com.br';
    const existingDemo = db.prepare('SELECT id FROM users WHERE email = ?').get(demoEmail);
    if (!existingDemo) {
      const passwordHash = await bcrypt.hash('Demo@123', 12);
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, age, cpf, phone, role, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'user', 1)`
      ).run(
        crypto.randomUUID(),
        'Mariana Silva',
        demoEmail,
        passwordHash,
        29,
        '12345678909',
        '11999990000'
      );
      console.log(`[Seed] Usuário demo criado: ${demoEmail}`);
    }
  }

  // Seed the 40 original questions if questions table is empty (or upgrading from old 20-question seed without sessions)
  const qCount = db.prepare('SELECT COUNT(*) as count FROM questions').get() as { count: number };
  const hasNewSeed = db.prepare("SELECT id FROM questions WHERE id = 'q-vm-01'").get();
  const hasSessions = (db.prepare('SELECT COUNT(*) as c FROM test_sessions').get() as { c: number }).c > 0;

  if (qCount.count === 0 || !hasNewSeed) {
    const items = buildInitial40Questions();

    const insertQ = db.prepare(
      `INSERT OR IGNORE INTO questions (
        id, category, difficulty, question_type, question_text,
        question_image, correct_option_id, explanation, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const insertOpt = db.prepare(
      `INSERT OR IGNORE INTO question_options (id, question_id, option_text, option_image, display_order)
       VALUES (?, ?, ?, ?, ?)`
    );

    const tx = db.transaction(() => {
      if (qCount.count > 0 && !hasNewSeed) {
        if (!hasSessions) {
          db.prepare('DELETE FROM question_options').run();
          db.prepare('DELETE FROM questions').run();
        } else {
          // Preserve legacy questions for historical sessions while deactivating ONLY legacy IDs
          db.prepare(
            `UPDATE questions SET active = 0, updated_at = datetime('now')
             WHERE id LIKE 'q-pat-%' OR id LIKE 'q-num-%' OR id LIKE 'q-log-%' OR id LIKE 'q-esp-%'`
          ).run();
        }
      }
      for (const q of items) {
        const correctOptionId = `${q.id}-opt-${q.correct_index}`;
        insertQ.run(
          q.id,
          q.category,
          q.difficulty,
          q.question_type,
          q.question_text,
          q.question_image,
          correctOptionId,
          q.explanation
        );
        q.options.forEach((opt, idx) => {
          insertOpt.run(`${q.id}-opt-${idx}`, q.id, opt.text, opt.image, idx);
        });
      }
    });

    tx();
    console.log(`[Seed] ${items.length} perguntas originais (12 matrizes, 8 sequências, 8 espaciais, 6 numéricas, 6 lógicas) inseridas.`);
  }
}

if (require.main === module) {
  runSeed()
    .then(() => {
      console.log('[Seed] Concluído com sucesso.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Erro:', err);
      process.exit(1);
    });
}
