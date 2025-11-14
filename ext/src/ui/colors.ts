export type Axis =
  | 'cognitive_load'
  | 'confidence'
  | 'risk'
  | 'attention'
  | 'mode'
  | 'agency'
  | 'diversity';

export type Scheme = 'default' | 'cvd_safe';

export interface StatusInput {
  axis: Axis;
  value: number;
  secondary?: number;
  scheme?: Scheme;
}

export interface IconColor {
  hex: string;
  fg: string;
  bg: string;
  label: 'safe' | 'warn' | 'risk' | 'neutral' | 'info';
}

export const BASE = {
  bg: '#16181C',
  surface: '#1F2328',
  border: '#2A2E34',
  fg: '#E6E7EA',
  muted: '#A9ACB4'
};

const P = {
  load_scale: ['#2C7FB8', '#E6C229', '#D95F02'],
  conf_scale: ['#A6A6A6', '#7DB7E8', '#2C7FB8'],
  risk_cat: ['#3CB371', '#F0C419', '#D92D20'],
  att_scale: ['#8DA0CB', '#66C2A5', '#F29A61'],
  mode_bin: { explore: '#2C7FB8', exploit: '#3CB371', over: '#F29A61' },
  agency_scale: ['#A6A6A6', '#3CB371', '#F29A61'],
  div_scale: ['#3CB371', '#F0C419', '#D92D20'],
  fg: '#E6E7EA',
  bg: '#1F2328'
};

const CVD = {
  load_scale: ['#2C7FB8', '#F2C744', '#D95F02'],
  conf_scale: ['#9E9E9E', '#8DA0CB', '#4E79A7'],
  risk_cat: ['#4E79A7', '#F28E2B', '#E15759'],
  att_scale: ['#B39DDB', '#80CBC4', '#F28E2B'],
  mode_bin: { explore: '#4E79A7', exploit: '#80CBC4', over: '#F28E2B' },
  agency_scale: ['#9E9E9E', '#80CBC4', '#F28E2B'],
  div_scale: ['#80CBC4', '#F2C744', '#E15759'],
  fg: '#FFFFFF',
  bg: '#1F2328'
};

function clamp(v: number) {
  return Math.max(0, Math.min(1, v));
}

function lerpColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = (pa >> 16) & 255;
  const g = (pa >> 8) & 255;
  const bl = pa & 255;
  const r2 = (pb >> 16) & 255;
  const g2 = (pb >> 8) & 255;
  const b2 = pb & 255;
  const nr = Math.round(r + (r2 - r) * t);
  const ng = Math.round(g + (g2 - g) * t);
  const nb = Math.round(bl + (b2 - bl) * t);
  return '#' + ((1 << 24) + (nr << 16) + (ng << 8) + nb).toString(16).slice(1);
}

function piecewiseScale(scale: string[], value: number): string {
  const t = clamp(value);
  if (t <= 0.5) return lerpColor(scale[0], scale[1], t * 2);
  return lerpColor(scale[1], scale[2], (t - 0.5) * 2);
}

function bucket3(scale: string[], value: number): { hex: string; label: IconColor['label'] } {
  if (value < 0.34) return { hex: scale[0], label: 'safe' };
  if (value < 0.67) return { hex: scale[1], label: 'warn' };
  return { hex: scale[2], label: 'risk' };
}

const last: Partial<Record<Axis, { hex: string; label: IconColor['label'] }>> = {};

function applyHysteresis(axis: Axis, next: { hex: string; label: IconColor['label'] }) {
  const previous = last[axis];
  if (!previous) {
    last[axis] = next;
    return next;
  }
  if (previous.label === next.label) {
    last[axis] = next;
    return next;
  }
  const isHardFlip =
    (previous.label === 'safe' && next.label === 'risk') ||
    (previous.label === 'risk' && next.label === 'safe');
  if (isHardFlip) return previous;
  last[axis] = next;
  return next;
}

export function pickIconColor(input: StatusInput): IconColor {
  const scheme = input.scheme === 'cvd_safe' ? CVD : P;
  const value = clamp(input.value);
  switch (input.axis) {
    case 'cognitive_load': {
      const hex = piecewiseScale(scheme.load_scale, value);
      const label: IconColor['label'] = value < 0.33 ? 'safe' : value < 0.66 ? 'warn' : 'risk';
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case 'confidence': {
      const hex = piecewiseScale(scheme.conf_scale, value);
      const label: IconColor['label'] = value < 0.33 ? 'info' : value < 0.66 ? 'neutral' : 'safe';
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case 'risk': {
      const result = applyHysteresis('risk', bucket3(scheme.risk_cat, value));
      return { hex: result.hex, fg: scheme.fg, bg: scheme.bg, label: result.label };
    }
    case 'attention': {
      const overFocus = (input.secondary ?? 0) > 0.75;
      const hex = overFocus ? scheme.att_scale[2] : piecewiseScale(scheme.att_scale, value);
      const label: IconColor['label'] = overFocus
        ? 'warn'
        : value < 0.33
        ? 'warn'
        : value < 0.66
        ? 'safe'
        : 'warn';
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case 'mode': {
      const hex =
        value < 0.4 ? scheme.mode_bin.explore : value < 0.8 ? scheme.mode_bin.exploit : scheme.mode_bin.over;
      const label: IconColor['label'] = value < 0.4 ? 'info' : value < 0.8 ? 'safe' : 'warn';
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case 'agency': {
      const hex =
        value < 0.4 ? scheme.agency_scale[0] : value < 0.8 ? scheme.agency_scale[1] : scheme.agency_scale[2];
      const label: IconColor['label'] = value < 0.4 ? 'neutral' : value < 0.8 ? 'safe' : 'warn';
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case 'diversity': {
      const { hex, label } = bucket3(scheme.div_scale, 1 - value);
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    default:
      return { hex: scheme.bg, fg: scheme.fg, bg: scheme.bg, label: 'neutral' };
  }
}
