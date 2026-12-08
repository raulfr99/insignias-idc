import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle, KeyRound } from 'lucide-react';

/**
 * UIProvider: toasts + modales de confirmación.
 * Reemplaza window.alert() y window.confirm() por componentes con la identidad IDC.
 *
 *   const { toast, confirm } = useUI();
 *   toast('Guardado', { type: 'success' });
 *   const ok = await confirm({ title: 'Eliminar plantilla', message: '¿Seguro?' });
 */

const UIContext = createContext(null);

export function useUI() {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('useUI fuera de <UIProvider>');
  return ctx;
}

let toastId = 0;

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [promptState, setPromptState] = useState(null);
  const resolver = useRef(null);
  const promptResolver = useRef(null);

  const dismiss = useCallback((id) => {
    setToasts((xs) => xs.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((message, opts = {}) => {
    const id = ++toastId;
    const t = {
      id,
      message,
      type: opts.type || 'info',
      title: opts.title || null,
      duration: opts.duration ?? (opts.type === 'error' ? 6000 : 4000),
    };
    setToasts((xs) => [...xs, t]);
    if (t.duration > 0) setTimeout(() => dismiss(id), t.duration);
    return id;
  }, [dismiss]);

  const confirm = useCallback((opts = {}) => {
    return new Promise((resolve) => {
      resolver.current = resolve;
      setConfirmState({
        title: opts.title || 'Confirmar',
        message: opts.message || '¿Continuar?',
        confirmText: opts.confirmText || 'Confirmar',
        cancelText: opts.cancelText || 'Cancelar',
        danger: !!opts.danger,
        icon: opts.danger ? 'warning' : (opts.icon || 'info'),
      });
    });
  }, []);

  function onConfirmChoice(value) {
    setConfirmState(null);
    if (resolver.current) {
      resolver.current(value);
      resolver.current = null;
    }
  }

  /**
   * prompt({ title, message, placeholder, expectedValue?, danger?, confirmText? })
   *   - Si se pasa expectedValue, el botón queda deshabilitado hasta que el
   *     input coincida exacto (útil para acciones destructivas tipo "escribe el ID").
   *   - Devuelve string|null.
   */
  const prompt = useCallback((opts = {}) => {
    return new Promise((resolve) => {
      promptResolver.current = resolve;
      setPromptState({
        title: opts.title || 'Confirmar',
        message: opts.message || '',
        placeholder: opts.placeholder || '',
        confirmText: opts.confirmText || 'Confirmar',
        cancelText: opts.cancelText || 'Cancelar',
        expectedValue: opts.expectedValue != null ? String(opts.expectedValue) : null,
        danger: !!opts.danger,
      });
    });
  }, []);

  function onPromptChoice(value) {
    setPromptState(null);
    if (promptResolver.current) {
      promptResolver.current(value);
      promptResolver.current = null;
    }
  }

  return (
    <UIContext.Provider value={{ toast, confirm, prompt, dismiss }}>
      {children}
      <ToastStack toasts={toasts} onDismiss={dismiss} />
      {confirmState && (
        <ConfirmModal
          state={confirmState}
          onCancel={() => onConfirmChoice(false)}
          onConfirm={() => onConfirmChoice(true)}
        />
      )}
      {promptState && (
        <PromptModal
          state={promptState}
          onCancel={() => onPromptChoice(null)}
          onConfirm={(v) => onPromptChoice(v)}
        />
      )}
    </UIContext.Provider>
  );
}

function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="true">
      {toasts.map((t) => {
        const Icon = t.type === 'success' ? CheckCircle2
          : t.type === 'error' ? AlertCircle
          : t.type === 'warning' ? AlertTriangle
          : Info;
        return (
          <div key={t.id} className={`toast toast-${t.type}`} role="status">
            <Icon size={18} className="toast-icon" />
            <div className="toast-body">
              {t.title && <div className="toast-title">{t.title}</div>}
              <div className="toast-msg">{t.message}</div>
            </div>
            <button className="toast-close" aria-label="Cerrar" onClick={() => onDismiss(t.id)}>
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function PromptModal({ state, onCancel, onConfirm }) {
  const [value, setValue] = useState('');
  const matches = state.expectedValue == null || value.trim() === state.expectedValue;
  return (
    <div className="ui-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <form
        className="ui-modal"
        role="dialog"
        aria-modal="true"
        onSubmit={(e) => { e.preventDefault(); if (matches) onConfirm(value); }}
      >
        <div className={`ui-modal-icon ${state.danger ? 'is-danger' : ''}`}><KeyRound size={22} /></div>
        <h3 className="ui-modal-title">{state.title}</h3>
        {state.message && <p className="ui-modal-message">{state.message}</p>}
        <input
          className="ui-modal-input"
          type="text"
          autoFocus
          placeholder={state.placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {state.expectedValue && !matches && value.length > 0 && (
          <div style={{ fontSize: 12, color: 'var(--idc-red)', marginBottom: 10 }}>
            Debe coincidir exactamente con <strong>{state.expectedValue}</strong>
          </div>
        )}
        <div className="ui-modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{state.cancelText}</button>
          <button
            type="submit"
            className={state.danger ? 'btn btn-danger' : 'btn btn-primary'}
            disabled={!matches}
          >
            {state.confirmText}
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmModal({ state, onCancel, onConfirm }) {
  const Icon = state.icon === 'warning' ? AlertTriangle
    : state.icon === 'success' ? CheckCircle2
    : Info;
  return (
    <div className="ui-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="ui-modal" role="dialog" aria-modal="true" aria-labelledby="ui-modal-title">
        <div className={`ui-modal-icon ${state.danger ? 'is-danger' : ''}`}>
          <Icon size={22} />
        </div>
        <h3 id="ui-modal-title" className="ui-modal-title">{state.title}</h3>
        <p className="ui-modal-message">{state.message}</p>
        <div className="ui-modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{state.cancelText}</button>
          <button
            type="button"
            className={state.danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
            autoFocus
          >
            {state.confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
