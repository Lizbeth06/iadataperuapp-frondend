import { Component, inject, LOCALE_ID, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MaterialModule } from '../../../material/material.module';
import { CursoService } from '../../../services/curso.service';
import { Curso } from '../../../model/curso';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { PagoPasarelaService } from '../../../services/pago-pasarela.service';
import { CulqiCheckoutService, CulqiPagoCanceladoError } from '../../../services/culqi-checkout.service';
import { DocumentoClienteService } from '../../../services/documento-cliente.service';
import { Tipodocumento } from '../../../model/tipodocumento';
import { environment } from '../../../../environments/environment';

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
export class CheckoutFormComponent implements OnInit, OnDestroy {
  readonly telefonoEmpresa = environment.TELEFONO_EMPRESA;
  readonly panelOpenState = signal(false);
  idCurso: number | undefined;
  cursoslista!: Curso;
  metodoPago: 'MANUAL' | 'QR' | 'TARJETACULQI' = 'QR';
  tipoDocumento = 1;
  tiposDocumento: Tipodocumento[] = [];
  nombres = '';
  apaterno = '';
  amaterno = '';
  email = '';
  telefono = '';
  documento = '';
  aceptaTerminosCondiciones = false;
  aceptaPoliticaCambiosDevoluciones = false;
  procesandoPago = false;
  buscandoDocumento = false;
  sinResultadosDocumento = false;
  estadoPago = '';
  pagoConfirmado = false;
  usuarioIntranet = '';
  passwordIntranet = '';
  cuentaNueva: boolean | null = null;
  readonly intranetUrl = 'https://campus.iadataperu.com/';
  readonly recuperarCuentaUrl = 'https://campus.iadataperu.com/recuperar';
  private intervaloQr: ReturnType<typeof setInterval> | undefined;
  private resolverEsperaQr: (() => void) | undefined;
  private referenciaQrPendiente: string | null = null;
  private culqiQrPendiente: string | null = null;
  private montoQrPendiente = 0;

  private autoBusquedaDocumento?: ReturnType<typeof setTimeout>;
  private ultimoDocumentoBuscado = '';

  private readonly cursoService = inject(CursoService);
  private readonly pagoPasarelaService = inject(PagoPasarelaService);
  private readonly culqiCheckoutService = inject(CulqiCheckoutService);
  private readonly documentoClienteService = inject(DocumentoClienteService);

  ngOnInit(): void {
    this.documentoClienteService.obtenerTipos().subscribe({
      next: tipos => this.tiposDocumento = tipos,
      error: () => Swal.fire({ icon: 'error', title: 'No se pudieron cargar los tipos de documento' }),
    });
    const state = history.state;
    this.idCurso = state?.idCurso;

    if (!this.idCurso) {
      console.warn('No se recibió ID del curso');
    } else {
      this.cursoService.findById(this.idCurso).subscribe((data) => this.cursoslista = data);
    }
  }

  ngOnDestroy(): void {
    this.detenerConsultaQr();
  }

  seleccionarMetodo(metodo: 'MANUAL' | 'QR' | 'TARJETACULQI'): void {
    if (metodo !== 'QR') {
      this.detenerConsultaQr();
    }
    this.pagoConfirmado = false;
    this.usuarioIntranet = '';
    this.passwordIntranet = '';
    this.cuentaNueva = null;
    this.metodoPago = metodo;
    if (metodo === 'QR') {
      this.estadoPago = '';
    }
  }

  cambiarTipoDocumento(): void {
    if (this.autoBusquedaDocumento) clearTimeout(this.autoBusquedaDocumento);
    this.autoBusquedaDocumento = undefined;
    this.ultimoDocumentoBuscado = '';
    this.documento = '';
    this.nombres = '';
    this.apaterno = '';
    this.amaterno = '';
    this.sinResultadosDocumento = false;
  }

  get maxDocumento(): number {
    return this.tipoDocumento === 1 ? 8 : this.tipoDocumento === 3 ? 11 : 12;
  }

  validarDocumento(): boolean {
    const documento = this.documento.trim();
    if (this.tipoDocumento === 1) return /^\d{8}$/.test(documento);
    if (this.tipoDocumento === 3) return /^\d{11}$/.test(documento);
    return /^[a-zA-Z0-9]{6,12}$/.test(documento);
  }

  async buscarPersona(mostrarInvalidacion = true): Promise<void> {
    if (!this.validarDocumento()) {
      if (mostrarInvalidacion) {
        await Swal.fire({ icon: 'warning', title: 'Documento inválido', text: this.mensajeValidacionDocumento });
      }
      return;
    }

    this.nombres = '';
    this.apaterno = '';
    this.amaterno = '';
    this.sinResultadosDocumento = false;
    this.buscandoDocumento = true;
    try {
      const persona = await this.documentoClienteService.buscar(this.tipoDocumento, this.documento.trim());
      if (!persona) {
        this.sinResultadosDocumento = true;
        await Swal.fire({ icon: 'info', title: 'Sin resultados', text: 'No se encontraron datos para el documento. Puedes ingresarlos manualmente.' });
        return;
      }
      this.nombres = persona.nombres;
      this.apaterno = persona.apaterno;
      this.amaterno = persona.amaterno;
      this.sinResultadosDocumento = false;
      if (persona.correo) this.email = persona.correo;
      if (persona.telefono) this.telefono = persona.telefono;
    } catch {
      await Swal.fire({ icon: 'error', title: 'No se pudo consultar el documento', text: 'Verifica tu conexión e inténtalo nuevamente.' });
    } finally {
      this.buscandoDocumento = false;
    }
  }

  private get mensajeValidacionDocumento(): string {
    if (this.tipoDocumento === 1) return 'El DNI debe tener 8 dígitos.';
    if (this.tipoDocumento === 3) return 'El RUC debe tener 11 dígitos.';
    return 'El documento debe tener entre 6 y 12 caracteres alfanuméricos.';
  }

  async pagarConPasarela(): Promise<void> {
    if (!this.validarAceptacion()) return;
    if (!this.cursoslista?.idCurso) {
      await Swal.fire({ icon: 'warning', title: 'Curso no disponible', text: 'Vuelve a seleccionar el curso.' });
      return;
    }
    if (!this.tipoDocumento || !this.validarDocumento() || !this.nombres.trim() || !this.email.trim() || !this.telefono.trim()
      || (this.tipoDocumento === 1 && (!this.apaterno.trim() || !this.amaterno.trim()))
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email.trim())) {
      await Swal.fire({ icon: 'warning', title: 'Datos incompletos', text: 'Revisa el documento, nombre o razón social, correo y celular. Para DNI también se requieren ambos apellidos.' });
      return;
    }

    this.procesandoPago = true;
    this.estadoPago = 'Procesando pago';

    try {
      if (this.metodoPago === 'QR' && this.referenciaQrPendiente) {
        const config = await firstValueFrom(this.pagoPasarelaService.obtenerConfiguracion());
        if (!config.publicKey) throw new Error('SICAC no tiene configurada la llave pública de Culqi.');
        if (!this.culqiQrPendiente) throw new Error('SICAC no tiene el ID de orden Culqi para reabrir el pago.');
        await this.culqiCheckoutService.abrirCheckoutQr(
          config.publicKey, this.montoQrPendiente, this.email.trim(), this.culqiQrPendiente,
        );
        this.estadoPago = 'Esperando confirmación del pago QR';
        return;
      }

      let sourceId: string | undefined;
      if (this.metodoPago === 'TARJETACULQI') {
        if (!this.telefono.trim()) throw new Error('Ingresa el número celular para tarjeta de Crédito/Débito.');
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
        aceptaTerminosCondiciones: this.aceptaTerminosCondiciones,
        aceptaPoliticaCambiosDevoluciones: this.aceptaPoliticaCambiosDevoluciones,
        cliente: {
          idTipoDocumento: this.tipoDocumento,
          nombres: this.nombres.trim(),
          apaterno: this.apaterno.trim(),
          amaterno: this.amaterno.trim(),
          email: this.email.trim(),
          telefono: this.telefono.trim(),
          documento: this.documento.trim(),
        },
        items: [{ tipo: 'CURSO', id: this.cursoslista.idCurso, cantidad: 1 }],
      }));

      const estado = (resultado.estado || '').toUpperCase();
      if (estado === 'PENDIENTE') {
        if (!resultado.referencia) throw new Error('SICAC no devolvió una referencia de pago.');
        if (this.metodoPago === 'QR') {
          const orderId = resultado.culqiOrderId || resultado.referencia;
          if (!orderId.startsWith('ord_')) throw new Error('SICAC no devolvió un ID de orden Culqi válido.');
          this.referenciaQrPendiente = resultado.referencia;
          this.culqiQrPendiente = orderId;
          this.montoQrPendiente = resultado.montoCentimos ?? Math.round(this.montoCurso * 100);
          const config = await firstValueFrom(this.pagoPasarelaService.obtenerConfiguracion());
          if (!config.publicKey) throw new Error('SICAC no tiene configurada la llave pública de Culqi.');
          await this.culqiCheckoutService.abrirCheckoutQr(
            config.publicKey, this.montoQrPendiente, this.email.trim(), orderId,
          );
        }
        this.estadoPago = 'Esperando confirmación del pago QR';
        if (!this.intervaloQr) void this.esperarPagoQr(resultado.referencia);
      } else if (estado === 'PAGADO') {
        await this.confirmarPagoInscrito(resultado.referencia);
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

  private detenerConsultaQr(): void {
    if (this.intervaloQr) {
      clearInterval(this.intervaloQr);
      this.intervaloQr = undefined;
    }
    this.resolverEsperaQr?.();
    this.resolverEsperaQr = undefined;
    this.referenciaQrPendiente = null;
    this.culqiQrPendiente = null;
    this.montoQrPendiente = 0;
    this.estadoPago = '';
  }

  private finalizarConsultaQr(): void {
    if (this.intervaloQr) {
      clearInterval(this.intervaloQr);
      this.intervaloQr = undefined;
    }
    this.resolverEsperaQr?.();
    this.resolverEsperaQr = undefined;
    this.referenciaQrPendiente = null;
    this.culqiQrPendiente = null;
    this.montoQrPendiente = 0;
  }

  private async esperarPagoQr(referencia: string): Promise<void> {
    let intentos = 0;
    await new Promise<void>((resolve) => {
      this.resolverEsperaQr = resolve;
      this.intervaloQr = setInterval(async () => {
        intentos++;
        try {
          const resultado = await firstValueFrom(this.pagoPasarelaService.consultarPago(referencia));
          const estado = (resultado.estado || '').toUpperCase();
          if (estado === 'PAGADO') {
            this.finalizarConsultaQr();
            await this.confirmarPagoInscrito(referencia);
            resolve();
          } else if (estado === 'RECHAZADO' || estado === 'EXPIRADO') {
            this.finalizarConsultaQr();
            this.estadoPago = estado === 'EXPIRADO' ? 'Orden expirada' : 'Pago rechazado';
            await Swal.fire({ icon: 'error', title: 'Pago no confirmado', text: resultado.mensaje || `Estado: ${estado}` });
            resolve();
          } else if (intentos >= 288) {
            this.finalizarConsultaQr();
            this.estadoPago = 'Tiempo de espera agotado';
            resolve();
          }
        } catch {
          // Reintenta hasta completar el tiempo máximo de espera.
        }
      }, 5000);
    });
  }

  private async confirmarPagoInscrito(referencia?: string): Promise<void> {
    this.estadoPago = 'Pago confirmado';
    this.pagoConfirmado = true;

    if (referencia) {
      try {
        const credenciales = await firstValueFrom(this.pagoPasarelaService.obtenerCredenciales(referencia));
        if ((credenciales.estado || '').toUpperCase() === 'PAGADO') {
          this.usuarioIntranet = credenciales.username || '';
          this.cuentaNueva = credenciales.cuentaNueva ?? null;
          this.passwordIntranet = this.cuentaNueva === true ? credenciales.password || '' : '';
        }
      } catch {
        this.usuarioIntranet = '';
        this.passwordIntranet = '';
        this.cuentaNueva = null;
      }
    }

    await Swal.fire({
      icon: 'success',
      title: '¡Pago confirmado!',
      text: 'Tu matrícula fue registrada correctamente. Ya puedes ingresar a la intranet.'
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

  private validarAceptacion(): boolean {
    if (this.aceptaTerminosCondiciones && this.aceptaPoliticaCambiosDevoluciones) return true;
    void Swal.fire({
      icon: 'warning',
      title: 'Aceptación requerida',
      text: 'Debes aceptar los Términos y Condiciones y la Política de Cambios y Devoluciones para continuar.'
    });
    return false;
  }

  async continuarPagoManual(): Promise<void> {
    if (!this.validarAceptacion()) return;
    if (!this.cursoslista?.idCurso) {
      await Swal.fire({ icon: 'warning', title: 'Curso no disponible', text: 'Vuelve a seleccionar el curso.' });
      return;
    }

    const ventana = window.open('', '_blank');
    try {
      await firstValueFrom(this.pagoPasarelaService.registrarAceptacionManual({
        tipoCheckout: 'CURSO',
        referencias: [{ id: this.cursoslista.idCurso, cantidad: 1 }],
        aceptaTerminosCondiciones: this.aceptaTerminosCondiciones,
        aceptaPoliticaCambiosDevoluciones: this.aceptaPoliticaCambiosDevoluciones
      }));
      const telefono = '51918496515';
      const nombreCurso = this.cursoslista.titulo || 'el curso';
      const mensaje = encodeURIComponent(`Hola, quiero más información y voy enviar mis requisitos del curso "${nombreCurso}"`);
      const url = `https://api.whatsapp.com/send?phone=${telefono}&text=${mensaje}`;
      if (ventana) ventana.location.href = url;
      else window.location.href = url;
    } catch {
      ventana?.close();
      await Swal.fire({ icon: 'error', title: 'No se pudo registrar la aceptación', text: 'Intenta nuevamente antes de continuar con el pago manual.' });
    }
  }

  getTextoCertificadoManual(): string {
    if (!this.cursoslista) return '';

    const fechaFinal = new Date(this.cursoslista.fechaFinal);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    fechaFinal.setHours(0, 0, 0, 0);

    if (this.cursoslista.estado === 3) {
      return 'El certificado se obtiene automáticamente con un examen de suficiencia.';
    }

    if (fechaFinal < hoy) {
      return 'El certificado se obtiene automáticamente con un examen de suficiencia.';
    }

    return 'El certificado se obtiene al aprobar el examen y finalizar.';
  }

  esCursoFinalizadoParaPasarela(): boolean {
    if (!this.cursoslista) return false;

    const fechaFinal = new Date(this.cursoslista.fechaFinal);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    fechaFinal.setHours(0, 0, 0, 0);

    return this.cursoslista.estado === 3 || fechaFinal < hoy;
  }

  getTextoCertificadoPasarela(): string {
    if (!this.cursoslista) return '';

    const fechaFinal = new Date(this.cursoslista.fechaFinal);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    fechaFinal.setHours(0, 0, 0, 0);

    if (this.cursoslista.estado === 3) {
      return 'El certificado se obtiene automáticamente con un examen de suficiencia.';
    }

    if (fechaFinal < hoy) {
      return 'El certificado se obtiene automáticamente con un examen de suficiencia.';
    }

    return 'El certificado se obtiene al aprobar el examen y finalizar.';
  }

  onDocumentoChange(): void {
    if (this.autoBusquedaDocumento) clearTimeout(this.autoBusquedaDocumento);
    this.autoBusquedaDocumento = undefined;

    const documento = this.documento.trim();
    if (!documento || this.buscandoDocumento || documento === this.ultimoDocumentoBuscado) return;

    this.autoBusquedaDocumento = setTimeout(() => {
      if (this.validarDocumento()) {
        this.ultimoDocumentoBuscado = documento;
        void this.buscarPersona(false);
      }
    }, 350);
  }
}