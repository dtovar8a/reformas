import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEditor } from '../src/state/editor';

describe('avisos pasajeros', () => {
  afterEach(() => {
    vi.useRealTimers();
    useEditor.getState().setNotice(null);
  });

  it('un aviso repetido dura su plazo entero: no lo quita el plazo del anterior', () => {
    vi.useFakeTimers();
    const s = useEditor.getState();
    s.flashNotice('Bloqueado', 4500);
    vi.advanceTimersByTime(4000);
    s.flashNotice('Bloqueado', 4500);
    vi.advanceTimersByTime(1000);
    expect(useEditor.getState().notice).toBe('Bloqueado');
    vi.advanceTimersByTime(3600);
    expect(useEditor.getState().notice).toBeNull();
  });

  it('un aviso fijo no lo quita el plazo de uno pasajero anterior', () => {
    vi.useFakeTimers();
    const s = useEditor.getState();
    s.flashNotice('Fija la escala', 4500);
    s.setNotice('Fija la escala');
    vi.advanceTimersByTime(5000);
    expect(useEditor.getState().notice).toBe('Fija la escala');
  });
});
