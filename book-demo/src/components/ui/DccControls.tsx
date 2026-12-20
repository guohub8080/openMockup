/**
 * Precision 3D Studio UI Kit:
 * - Clean inline label-left / scrubbable-value-right numeric rows with filled Blender sliders
 * - Click value to type exact numbers OR drag horizontally to scrub (Shift = 0.2× precision)
 * - Radix-powered switches, selects, collapsible sections, and action buttons
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useBi } from '../../studio/i18n';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Switch } from './switch';

export function DccSection({
  title,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  badge?: string | number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="dcc-section" data-open={open ? 'true' : 'false'}>
      <button
        type="button"
        className="dcc-section-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="dcc-section-title">{title}</span>
        {badge !== undefined && <span className="dcc-section-badge">{badge}</span>}
        <ChevronRight className={`dcc-chevron${open ? ' open' : ''}`} size={13} />
      </button>
      {open && <div className="dcc-section-body">{children}</div>}
    </section>
  );
}

/**
 * Authentic Blender 4.x Always-Visible Filled Numeric Slider Bar:
 *   [ ████████░░░░░░  宽度           15.01 cm ]
 * - Permanently visible recessed track + proportional fill bar + edge handle (ZERO hover-hidden UI!)
 * - Drag horizontally anywhere on the bar to scrub smoothly (Shift = 0.2× precision)
 * - Click without dragging to type an exact number directly
 * - Supports `disabled` dimmed state cleanly
 */
export function DccSlider({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const { t } = useBi();
  const decimals = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
  const clamped = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState(clamped.toFixed(decimals));
  const barRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startVal: number }>({
    active: false,
    moved: false,
    startX: 0,
    startVal: 0,
  });

  useEffect(() => {
    if (!editing) setDraft(clamped.toFixed(decimals));
  }, [clamped, decimals, editing]);

  const commitDraft = () => {
    setEditing(false);
    const parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      onChange(Math.min(max, Math.max(min, parsed)));
    } else {
      setDraft(clamped.toFixed(decimals));
    }
  };

  return (
    <div
      ref={barRef}
      className={`bl-slider-bar${dragging ? ' dragging' : ''}${disabled ? ' disabled' : ''}`}
      role="slider"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      title={
        disabled
          ? undefined
          : t(
              `${label}: 左右拖动调节数值（按住 Shift 微调），单击输入精确值`,
              `${label}: Drag horizontally to scrub (hold Shift for fine step), click to type exact value`,
            )
      }
      onPointerDown={(e) => {
        if (disabled || editing) return;
        dragRef.current = { active: true, moved: false, startX: e.clientX, startVal: clamped };
        setDragging(true);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active || disabled) return;
        const dx = e.clientX - dragRef.current.startX;
        if (Math.abs(dx) > 3) dragRef.current.moved = true;
        if (!dragRef.current.moved) return;
        const barW = Math.max(120, barRef.current?.clientWidth ?? 200);
        const span = max - min;
        const fine = e.shiftKey ? 0.2 : 1.0;
        const raw = dragRef.current.startVal + (dx / barW) * span * fine;
        const snapped = Math.round(raw / step) * step;
        onChange(Math.min(max, Math.max(min, Number(snapped.toFixed(Math.max(decimals, 3))))));
      }}
      onPointerUp={(e) => {
        if (!dragRef.current.active) return;
        const wasDrag = dragRef.current.moved;
        dragRef.current.active = false;
        setDragging(false);
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
          (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        }
        if (!wasDrag && !disabled) {
          setDraft(clamped.toFixed(decimals));
          setEditing(true);
        }
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
        setDragging(false);
      }}
    >
      {/* Always-visible Blender proportional progress fill + crisp edge indicator */}
      <div className="bl-slider-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />

      <div className="bl-slider-inner">
        <span className="bl-slider-label" title={label}>
          {label}
        </span>

        {editing && !disabled ? (
          <div className="bx-val-edit-wrap" onPointerDown={(e) => e.stopPropagation()}>
            <input
              type="number"
              className="bx-val-edit"
              value={draft}
              step={step}
              min={min}
              max={max}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitDraft();
                if (e.key === 'Escape') {
                  setEditing(false);
                  setDraft(clamped.toFixed(decimals));
                }
              }}
            />
            {unit && <span className="bx-unit">{unit}</span>}
          </div>
        ) : (
          <span className="bl-slider-val">
            <span className="bx-val-num">{clamped.toFixed(decimals)}</span>
            {unit ? <span className="bx-unit">{unit}</span> : null}
          </span>
        )}
      </div>
    </div>
  );
}

export function DccToggle({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className={`dcc-toggle-row${disabled ? ' disabled' : ''}`}>
      <span className="bx-row-label">{label}</span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

export function DccSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
}) {
  const safeVal = options.some((o) => o.value === value) ? value : options[0]?.value ?? '';
  return (
    <div className="dcc-field">
      {label && <span className="dcc-label">{label}</span>}
      <Select value={safeVal} onValueChange={onChange}>
        <SelectTrigger aria-label={label || 'Select option'}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function DccTextInput({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="dcc-field">
      <span className="dcc-label">{label}</span>
      <input
        type="text"
        className="dcc-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function DccColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#ffffff';
  return (
    <div className="dcc-toggle-row">
      <span className="bx-row-label">{label}</span>
      <div className="dcc-color-right">
        <span className="dcc-val-mono">{safeHex.toUpperCase()}</span>
        <input
          type="color"
          className="dcc-color-swatch"
          value={safeHex}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}

export function DccAxisScrubber({
  axisLabel,
  axis,
  value,
  step = 0.1,
  decimals = 2,
  minVal,
  unit = '',
  onChange,
}: {
  axisLabel: string;
  axis: 'x' | 'y' | 'z' | 'u';
  value: number;
  step?: number;
  decimals?: number;
  minVal?: number;
  unit?: string;
  onChange: (next: number) => void;
}) {
  const { t } = useBi();
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState(value.toFixed(decimals));
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startVal: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startVal: 0,
  });

  useEffect(() => {
    if (!editing) setDraft(value.toFixed(decimals));
  }, [value, decimals, editing]);

  const commit = (raw: number, writeDraft = false) => {
    if (!Number.isFinite(raw)) return;
    const clamped = minVal !== undefined ? Math.max(minVal, raw) : raw;
    const rounded = Math.round(clamped * Math.pow(10, decimals)) / Math.pow(10, decimals);
    if (writeDraft) setDraft(rounded.toFixed(decimals));
    onChange(rounded);
  };

  const commitDraft = () => {
    const p = parseFloat(draft);
    if (Number.isFinite(p)) commit(p, true);
    else setDraft(value.toFixed(decimals));
    setEditing(false);
  };

  const nudge = (dir: -1 | 1) => {
    commit(value + dir * step, true);
  };

  return (
    <div
      className={`bl-axis-row axis-${axis}${dragging ? ' dragging' : ''}${editing ? ' editing' : ''}`}
      title={t(
        `左右拖动微调 ${axisLabel}（按住 Shift 精细微调），单击输入精确数值`,
        `Drag horizontally to scrub ${axisLabel} (hold Shift for fine step), click to type exact value`,
      )}
      onPointerDown={(e) => {
        if (editing || e.button !== 0) return;
        e.preventDefault();
        dragRef.current = {
          active: true,
          moved: false,
          startX: e.clientX,
          startVal: value,
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d.active) return;
        const dx = e.clientX - d.startX;
        if (!d.moved && Math.abs(dx) >= 3) {
          d.moved = true;
          setDragging(true);
        }
        if (d.moved) {
          const fine = e.shiftKey ? 0.2 : 1.0;
          commit(d.startVal + dx * step * 0.4 * fine, true);
        }
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        if (!d.active) return;
        d.active = false;
        setDragging(false);
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
          (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        }
        if (!d.moved) {
          setDraft(value.toFixed(decimals));
          setEditing(true);
        }
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
        setDragging(false);
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={t(`减少 ${axisLabel}`, `Decrease ${axisLabel}`)}
        className="bl-axis-step prev"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          nudge(-1);
        }}
      >
        <ChevronLeft size={12} />
      </button>

      <div className="bl-axis-inner">
        <span className={`bl-axis-key axis-${axis}`}>{axisLabel}</span>

        {editing ? (
          <div className="bx-val-edit-wrap" onPointerDown={(e) => e.stopPropagation()}>
            <input
              type="number"
              className="bx-val-edit"
              step={step}
              min={minVal}
              value={draft}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitDraft();
                if (e.key === 'Escape') {
                  setEditing(false);
                  setDraft(value.toFixed(decimals));
                }
              }}
            />
            {unit && <span className="bx-unit">{unit}</span>}
          </div>
        ) : (
          <span className="bl-slider-val">
            <span className="bx-val-num">{value.toFixed(decimals)}</span>
            {unit ? <span className="bx-unit">{unit}</span> : null}
          </span>
        )}
      </div>

      <button
        type="button"
        tabIndex={-1}
        aria-label={t(`增加 ${axisLabel}`, `Increase ${axisLabel}`)}
        className="bl-axis-step next"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          nudge(1);
        }}
      >
        <ChevronRight size={12} />
      </button>
    </div>
  );
}

export function DccButton({
  variant = 'flat',
  size = 'md',
  className = '',
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'flat' | 'slate' | 'soft' | 'accent' | 'primary' | 'warm' | 'danger';
  size?: 'sm' | 'md';
}) {
  return (
    <button
      type="button"
      className={`dcc-btn dcc-btn-${variant} dcc-btn-${size} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Crisp Blender-style 1-click segmented button bar (for persistent geometry/mode options) */
export function DccSegmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="dcc-seg-wrap">
      <span className="dcc-seg-label">{label}</span>
      <div className="dcc-seg-row" role="radiogroup" aria-label={label}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              className={`dcc-seg-btn${active ? ' active' : ''}`}
              onClick={() => onChange(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Stateless 1-click push-button bar (for one-shot pose/orientation actions that never lock as persistent state) */
export function DccActionRow({
  label,
  buttons,
  onAction,
}: {
  label: string;
  buttons: { action: string; label: string }[];
  onAction: (action: string) => void;
}) {
  return (
    <div className="dcc-seg-wrap">
      <span className="dcc-seg-label">{label}</span>
      <div className="dcc-action-row" role="group" aria-label={label}>
        {buttons.map((btn) => (
          <button
            key={btn.action}
            type="button"
            className="dcc-action-btn"
            data-pose-action={btn.action}
            onClick={() => onAction(btn.action)}
          >
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DccEmptyState({
  icon,
  title,
  subtitle,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="dcc-empty">
      {icon && <div className="dcc-empty-icon">{icon}</div>}
      <div className="dcc-empty-title">{title}</div>
      <div className="dcc-empty-sub">{subtitle}</div>
    </div>
  );
}

export function DccNotice({
  kind = 'ok',
  children,
}: {
  kind?: 'ok' | 'warn' | 'info';
  children: React.ReactNode;
}) {
  return <div className={`dcc-notice dcc-notice-${kind}`}>{children}</div>;
}

export function DccSplitter({
  direction,
  onDelta,
}: {
  direction: 'vertical' | 'horizontal';
  onDelta: (deltaPx: number) => void;
}) {
  const { t } = useBi();
  const dragRef = useRef<{ active: boolean; last: number }>({ active: false, last: 0 });
  return (
    <div
      className={`dcc-splitter dcc-splitter-${direction}`}
      title={t('拖动调整面板尺寸', 'Drag to resize panel')}
      onPointerDown={(e) => {
        e.preventDefault();
        dragRef.current = { active: true, last: direction === 'vertical' ? e.clientX : e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const pos = direction === 'vertical' ? e.clientX : e.clientY;
        const delta = pos - dragRef.current.last;
        dragRef.current.last = pos;
        if (delta !== 0) onDelta(delta);
      }}
      onPointerUp={(e) => {
        dragRef.current.active = false;
        if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
          (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    />
  );
}
