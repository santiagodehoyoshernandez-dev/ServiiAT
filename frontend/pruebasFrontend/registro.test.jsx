import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Registro from '../src/pages/registro';
const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

describe('Pruebas de registro - Registro (Frontend)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    window.alert = jest.fn();
  });

  test('debe limpiar números en el nombre y letras en el documento', () => {
    render(<Registro />);

    const inputNombre = screen.getByPlaceholderText('Primer Nombre*');
    const inputDocumento = screen.getByPlaceholderText('Número Documento*');

    fireEvent.change(inputNombre, { target: { value: 'Juan123!' } });
    fireEvent.change(inputDocumento, { target: { value: 'abc1234567890123' } });

    expect(inputNombre.value).toBe('Juan');
    expect(inputDocumento.value).toBe('1234567890');
  });

  test('debe mostrar alerta y no llamar a fetch si la contraseña tiene menos de 8 caracteres', () => {
    const { container } = render(<Registro />);

    fireEvent.change(screen.getByPlaceholderText('Contraseña (mín. 8)*'), {
      target: { value: '12345' },
    });

    fireEvent.submit(container.querySelector('form'));

    expect(window.alert).toHaveBeenCalledWith('La clave debe tener al menos 8 caracteres.');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('debe enviar el registro correctamente y redirigir a /login', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ mensaje: 'OK' }),
    });

    const { container } = render(<Registro />);

    fireEvent.change(screen.getByPlaceholderText('Primer Nombre*'), { target: { value: 'Carlos' } });
    fireEvent.change(screen.getByPlaceholderText('Primer Apellido*'), { target: { value: 'Pérez' } });
    fireEvent.change(screen.getByPlaceholderText('Número Documento*'), { target: { value: '1020304050' } });
    fireEvent.change(screen.getByPlaceholderText('Correo Electrónico*'), { target: { value: 'carlos@correo.com' } });
    fireEvent.change(screen.getByPlaceholderText('Contraseña (mín. 8)*'), { target: { value: 'Segura123' } });

    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(window.alert).toHaveBeenCalledWith('¡Registro Exitoso!');
      expect(mockNavigate).toHaveBeenCalledWith('/login');
    });
  });

  // ERR-FE: Va a fallar en ROJO hasta que uses .trim() al validar formData.clave
  test('ERR-FE: debe rechazar una contraseña de solo espacios en blanco sin llamar a fetch', () => {
    const { container } = render(<Registro />);

    fireEvent.change(screen.getByPlaceholderText('Contraseña (mín. 8)*'), {
      target: { value: '        ' }, // 8 espacios
    });

    fireEvent.submit(container.querySelector('form'));

    expect(window.alert).toHaveBeenCalledWith('La clave debe tener al menos 8 caracteres.');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});