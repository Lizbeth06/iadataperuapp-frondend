import { Injectable } from '@angular/core';

export class CulqiPagoCanceladoError extends Error {
  constructor() {
    super('Pago con tarjeta cancelado');
  }
}

@Injectable({ providedIn: 'root' })
export class CulqiCheckoutService {
  async abrirCheckoutQr(publicKey: string, totalCentimos: number, correo: string, orderId: string): Promise<void> {
    await this.cargarSdk();
    const globalCulqi: any = (window as any).Culqi;
    const Constructor: any = (window as any).CulqiCheckout || globalCulqi;
    const configuration = {
      settings: {
        title: 'Pago IADATA',
        currency: 'PEN',
        amount: totalCentimos,
      },
      options: {
        lang: 'es',
        modal: true,
        paymentMethods: {
          tarjeta: false,
          yape: true,
          billetera: true,
          bancaMovil: true,
          agente: true,
          cuotealo: false,
        },
        paymentMethodsSort: ['yape', 'billetera', 'bancaMovil', 'agente'],
      },
      client: { email: correo },
      order: { id: orderId },
      appearance: { theme: 'default' },
    };

    this.crearCheckout(Constructor, globalCulqi, publicKey, configuration).open();
  }

  async obtenerToken(publicKey: string, total: number, correo: string): Promise<string> {
    await this.cargarSdk();
    const globalCulqi: any = (window as any).Culqi;
    const Constructor: any = (window as any).CulqiCheckout || globalCulqi;

    const configuration = {
      settings: {
        title: 'Pago IADATA',
        currency: 'PEN',
        amount: Math.round(total * 100),
      },
      options: {
        lang: 'es',
        installments: true,
        modal: true,
        paymentMethods: {
          tarjeta: true,
          yape: false,
          billetera: false,
          bancaMovil: false,
          agente: false,
          cuotealo: false,
        },
        paymentMethodsSort: ['tarjeta'],
      },
      client: { email: correo },
      appearance: { theme: 'default' },
    };

    const checkout = this.crearCheckout(Constructor, globalCulqi, publicKey, configuration);

    return new Promise<string>((resolve, reject) => {
      let finished = false;
      let opened = false;
      const previous = (window as any).culqi;
      const timer = setInterval(() => {
        if (checkout.isOpen === true) opened = true;
        else if (opened && checkout.isOpen === false && !finished) {
          finished = true;
          clearInterval(timer);
          (window as any).culqi = previous;
          reject(new CulqiPagoCanceladoError());
        }
      }, 200);

      const callback = () => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        (window as any).culqi = previous;
        const response = (window as any).Culqi || checkout;
        if (response?.token?.id) resolve(response.token.id);
        else reject(new Error(response?.error?.user_message || 'Tarjeta rechazada o token inválido'));
      };

      (window as any).culqi = callback;
      checkout.culqi = callback;
      try {
        checkout.open();
      } catch (error) {
        clearInterval(timer);
        (window as any).culqi = previous;
        reject(error);
      }
    });
  }

  private crearCheckout(Constructor: any, globalCulqi: any, publicKey: string, configuration: any): any {
    if (typeof Constructor === 'function') {
      const checkout = new Constructor(publicKey, configuration);
      (window as any).Culqi = checkout;
      return checkout;
    }
    if (globalCulqi?.open) {
      globalCulqi.publicKey = publicKey;
      globalCulqi.settings = configuration.settings;
      globalCulqi.options = configuration.options;
      globalCulqi.order = configuration.order;
      globalCulqi.client = configuration.client;
      globalCulqi.appearance = configuration.appearance;
      return globalCulqi;
    }
    throw new Error('No se pudo inicializar el formulario seguro de Culqi');
  }

  private cargarSdk(): Promise<void> {
    if ((window as any).CulqiCheckout || (window as any).Culqi) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://js.culqi.com/checkout-js';
      script.onload = () => {
        if ((window as any).CulqiCheckout || (window as any).Culqi) resolve();
        else reject(new Error('Culqi no expuso el formulario de pago'));
      };
      script.onerror = () => reject(new Error('No se pudo cargar Culqi'));
      document.head.appendChild(script);
    });
  }
}
