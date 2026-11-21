import { Component, inject, LOCALE_ID, OnInit, signal } from '@angular/core';
import { Producto } from '../../../model/producto';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MaterialModule } from '../../../material/material.module';
import { ProductoService } from '../../../services/producto.service';
import { firstValueFrom } from 'rxjs';
import * as QRCode from 'qrcode';
import Swal from 'sweetalert2';
import { PagoPasarelaService } from '../../../services/pago-pasarela.service';
import { CulqiCheckoutService, CulqiPagoCanceladoError } from '../../../services/culqi-checkout.service';

@Component({
  selector: 'app-checkout-producto',
  standalone: true,
  imports: [MaterialModule, RouterModule, CommonModule, FormsModule],
  templateUrl: './checkout-producto.component.html',
  styleUrl: './checkout-producto.component.css',
  providers: [
    { provide: LOCALE_ID, useValue: 'es' },
    DatePipe
  ]
})
export class CheckoutProductoComponent implements OnInit {
  readonly panelOpenState = signal(false);
  idProducto: number | undefined;
  productolista!: Producto;
  metodoPago: 'MANUAL' | 'QR' | 'TARJETACULQI' = 'MANUAL';
  nombres = '';
  apellidos = '';
  email = '';
  telefono = '';
  documento = '';
  procesandoPago = false;
  qrDataUrl: string | null = null;
  estadoPago = '';
  private intervaloQr: ReturnType<typeof setInterval> | undefined;

  private readonly productoService = inject(ProductoService);
  private readonly pagoPasarelaService = inject(PagoPasarelaService);
  private readonly culqiCheckoutService = inject(CulqiCheckoutService);

  ngOnInit(): void {
    const state = history.state;
    this.idProducto = state?.idProducto;
    if (!this.idProducto) {
      console.warn('No se recibió ID del producto');
      return;
    }
    this.productoService.findById(this.idProducto).subscribe((data) => this.productolista = data);
  }

  seleccionarMetodo(metodo: 'MANUAL' | 'QR' | 'TARJETACULQI'): void {
    this.metodoPago = metodo;
    this.estadoPago = '';
  }

  async pagarConPasarela(): Promise<void> {
    if (!this.productolista?.idProducto) {
      await Swal.fire({ icon: 'warning', title: 'Producto no disponible', text: 'Vuelve a seleccionar el producto.' });
      return;
    }
    if (!this.nombres.trim() || !this.email.trim()) {
      await Swal.fire({ icon: 'warning', title: 'Datos incompletos', text: 'Ingresa nombres y correo electrónico.' });
      return;
    }

    this.procesandoPago = true;
    this.estadoPago = 'Procesando pago';
    try {
      let sourceId: string | undefined;
      if (this.metodoPago === 'TARJETACULQI') {
        if (!this.telefono.trim()) throw new Error('Ingresa el número celular para pagar con tarjeta.');
        const config = await firstValueFrom(this.pagoPasarelaService.obtenerConfiguracion());
        if (!config.publicKey) throw new Error('SICAC no tiene configurada la llave pública de Culqi.');
        sourceId = await this.culqiCheckoutService.obtenerToken(config.publicKey, this.montoProducto, this.email.trim());
      }

      const claveIdempotencia = globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `sicac-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const resultado = await firstValueFrom(this.pagoPasarelaService.iniciarPago({
        claveIdempotencia,
        metodo: this.metodoPago === 'QR' ? 'QR' : 'TARJETACULQI',
        moneda: 'PEN',
        sourceId,
        cliente: {
          nombres: this.nombres.trim(),
          apellidos: this.apellidos.trim(),
          email: this.email.trim(),
          telefono: this.telefono.trim(),
          documento: this.documento.trim(),
        },
        items: [{ tipo: 'PRODUCTO', id: this.productolista.idProducto, cantidad: 1 }],
      }));

      const estado = (resultado.estado || '').toUpperCase();
      if (estado === 'PENDIENTE') {
        if (!resultado.referencia) throw new Error('SICAC no devolvió una referencia de pago.');
        if (!resultado.qrData) throw new Error('SICAC no devolvió los datos del QR.');
        this.qrDataUrl = await QRCode.toDataURL(resultado.qrData, { width: 280, margin: 2 });
        this.estadoPago = 'Esperando confirmación del pago QR';
        await this.esperarPagoQr(resultado.referencia);
      } else if (estado === 'PAGADO') {
        this.estadoPago = 'Pago confirmado';
        await Swal.fire({ icon: 'success', title: 'Pago confirmado', text: 'Tu compra fue registrada correctamente.' });
      } else {
        throw new Error(resultado.mensaje || `Estado de pago no esperado: ${resultado.estado}`);
      }
    } catch (error: any) {
      if (error instanceof CulqiPagoCanceladoError) {
        this.estadoPago = 'Pago cancelado';
        return;
      }
      this.estadoPago = 'Error en el pago';
      await Swal.fire({ icon: 'error', title: 'Pago no procesado', text: error?.message || 'Ocurrió un error al procesar el pago.' });
    } finally {
      this.procesandoPago = false;
    }
  }

  private async esperarPagoQr(referencia: string): Promise<void> {
    let intentos = 0;
    await new Promise<void>((resolve) => {
      this.intervaloQr = setInterval(async () => {
        intentos++;
        try {
          const resultado = await firstValueFrom(this.pagoPasarelaService.consultarPago(referencia));
          const estado = (resultado.estado || '').toUpperCase();
          if (estado === 'PAGADO') {
            clearInterval(this.intervaloQr);
            this.estadoPago = 'Pago confirmado';
            await Swal.fire({ icon: 'success', title: 'Pago confirmado', text: 'Tu compra fue registrada correctamente.' });
            resolve();
          } else if (estado === 'RECHAZADO' || estado === 'EXPIRADO') {
            clearInterval(this.intervaloQr);
            this.estadoPago = estado === 'EXPIRADO' ? 'Orden expirada' : 'Pago rechazado';
            await Swal.fire({ icon: 'error', title: 'Pago no confirmado', text: resultado.mensaje || `Estado: ${estado}` });
            resolve();
          } else if (intentos >= 288) {
            clearInterval(this.intervaloQr);
            this.estadoPago = 'Tiempo de espera agotado';
            resolve();
          }
        } catch {
          // Reintenta hasta agotar el tiempo configurado.
        }
      }, 5000);
    });
  }

  get montoProducto(): number {
    return Number(this.productolista?.costoSoles || 0);
  }

  redirigirAWhatsApp(): void {
    const telefono = '51918496515';
    const nombreProducto = this.productolista?.titulo || 'el producto';
    const mensaje = encodeURIComponent(`Hola, quiero más información y voy a enviar mis datos del pedido "${nombreProducto}"`);
    window.open(`https://api.whatsapp.com/send?phone=${telefono}&text=${mensaje}`, '_blank');
  }
}