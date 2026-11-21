import { Component, inject, LOCALE_ID, OnInit, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MaterialModule } from '../../../material/material.module';
import { CursoService } from '../../../services/curso.service';
import { Curso } from '../../../model/curso';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import * as QRCode from 'qrcode';
import Swal from 'sweetalert2';
import { PagoPasarelaService } from '../../../services/pago-pasarela.service';
import { CulqiCheckoutService, CulqiPagoCanceladoError } from '../../../services/culqi-checkout.service';

@Component({
  selector: 'app-checkout-form',
  standalone: true,
  imports: [MaterialModule, RouterModule, CommonModule, FormsModule],
  templateUrl: './checkout-form.component.html',
  styleUrl: './checkout-form.component.css',
  providers: [
    { provide: LOCALE_ID, useValue: 'es' },
    DatePipe
  ]
})
export class CheckoutFormComponent implements OnInit {
  readonly panelOpenState = signal(false);
  idCurso: number | undefined;
  cursoslista!: Curso;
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

  private readonly cursoService = inject(CursoService);
  private readonly pagoPasarelaService = inject(PagoPasarelaService);
  private readonly culqiCheckoutService = inject(CulqiCheckoutService);

  ngOnInit(): void {
    const state = history.state;
    this.idCurso = state?.idCurso;

    if (!this.idCurso) {
      console.warn('No se recibió ID del curso');
    } else {
      this.cursoService.findById(this.idCurso).subscribe((data) => this.cursoslista = data);
    }
  }

  seleccionarMetodo(metodo: 'MANUAL' | 'QR' | 'TARJETACULQI'): void {
    this.metodoPago = metodo;
    this.estadoPago = '';
  }

  async pagarConPasarela(): Promise<void> {
    if (!this.cursoslista?.idCurso) {
      await Swal.fire({ icon: 'warning', title: 'Curso no disponible', text: 'Vuelve a seleccionar el curso.' });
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
        sourceId = await this.culqiCheckoutService.obtenerToken(config.publicKey, this.montoCurso, this.email.trim());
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
        items: [{ tipo: 'CURSO', id: this.cursoslista.idCurso, cantidad: 1 }],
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
        await Swal.fire({ icon: 'success', title: 'Pago confirmado', text: 'Tu inscripción fue registrada correctamente.' });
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
            await Swal.fire({ icon: 'success', title: 'Pago confirmado', text: 'Tu inscripción fue registrada correctamente.' });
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
          // Reintenta hasta completar el tiempo máximo de espera.
        }
      }, 5000);
    });
  }

  get montoCurso(): number {
    return Number(this.cursoslista?.costoremate || 0);
  }

  redirigirAWhatsApp(): void {
    const telefono = '51918496515';
    const nombreCurso = this.cursoslista?.titulo || 'el curso';
    const mensaje = encodeURIComponent(`Hola, quiero más información y voy enviar mis requisitos del curso "${nombreCurso}"`);
    window.open(`https://api.whatsapp.com/send?phone=${telefono}&text=${mensaje}`, '_blank');
  }
}