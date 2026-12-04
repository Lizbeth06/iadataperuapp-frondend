import { Component, inject, LOCALE_ID, OnInit, signal } from '@angular/core';
import { Producto } from '../../../model/producto';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MaterialModule } from '../../../material/material.module';
import { ProductoService } from '../../../services/producto.service';
import { firstValueFrom, forkJoin } from 'rxjs';
import Swal from 'sweetalert2';
import { PagoPasarelaService } from '../../../services/pago-pasarela.service';
import { CulqiCheckoutService, CulqiPagoCanceladoError } from '../../../services/culqi-checkout.service';
import { DocumentoClienteService } from '../../../services/documento-cliente.service';
import { Tipodocumento } from '../../../model/tipodocumento';
import { environment } from '../../../../environments/environment';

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
  readonly telefonoEmpresa = environment.TELEFONO_EMPRESA;
  readonly panelOpenState = signal(false);
  idProducto: number | undefined;
  productolista: Producto | null = null;
  lineasCompra: { producto: Producto; cantidad: number }[] = [];
  origenCarrito = false;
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
  private intervaloQr: ReturnType<typeof setInterval> | undefined;
  private referenciaQrPendiente: string | null = null;
  private culqiQrPendiente: string | null = null;
  private montoQrPendiente = 0;

  private readonly productoService = inject(ProductoService);
  private readonly pagoPasarelaService = inject(PagoPasarelaService);
  private readonly culqiCheckoutService = inject(CulqiCheckoutService);
  private readonly documentoClienteService = inject(DocumentoClienteService);

  private autoBusquedaDocumento?: ReturnType<typeof setTimeout>;
  private ultimoDocumentoBuscado = '';

  ngOnInit(): void {
    this.documentoClienteService.obtenerTipos().subscribe({
      next: tipos => this.tiposDocumento = tipos,
      error: () => Swal.fire({ icon: 'error', title: 'No se pudieron cargar los tipos de documento' }),
    });
    const state = history.state;
    this.origenCarrito = state?.origenCarrito === true;
    const items = this.normalizarItems(state?.items);

    if (items.length) {
      this.cargarProductos(items);
      return;
    }

    this.idProducto = Number(state?.idProducto) || undefined;
    if (this.idProducto) {
      this.cargarProductos([{ idProducto: this.idProducto, cantidad: 1 }]);
      return;
    }

    try {
      const carritoGuardado = this.normalizarItems(JSON.parse(localStorage.getItem('sicac-carrito-accesorios') || '[]'));
      if (carritoGuardado.length) {
        this.origenCarrito = true;
        this.cargarProductos(carritoGuardado);
        return;
      }
    } catch {
      // Continúa con el mensaje de navegación incompleta.
    }
    void Swal.fire({ icon: 'warning', title: 'Carrito vacío', text: 'Regresa a accesorios y agrega productos antes de pagar.' });
  }

  private normalizarItems(items: unknown): { idProducto: number; cantidad: number }[] {
    if (!Array.isArray(items)) return [];
    return items
      .map((item: any) => ({
        idProducto: Number(item?.idProducto),
        cantidad: Math.max(1, Math.floor(Number(item?.cantidad) || 1)),
      }))
      .filter(item => Number.isInteger(item.idProducto) && item.idProducto > 0);
  }

  private cargarProductos(items: { idProducto: number; cantidad: number }[]): void {
    forkJoin(items.map(item => this.productoService.findById(item.idProducto))).subscribe({
      next: productos => {
        this.lineasCompra = productos.map((producto, index) => ({ producto, cantidad: items[index].cantidad }));
        this.productolista = productos[0];
      },
      error: () => void Swal.fire({ icon: 'error', title: 'No se pudieron cargar los productos', text: 'Regresa a la tienda y vuelve a intentar.' }),
    });
  }

  seleccionarMetodo(metodo: 'MANUAL' | 'QR' | 'TARJETACULQI'): void {
    this.metodoPago = metodo;
    this.estadoPago = '';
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
    if (!this.productolista?.idProducto) {
      await Swal.fire({ icon: 'warning', title: 'Producto no disponible', text: 'Vuelve a seleccionar el producto.' });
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
        items: this.lineasCompra.map(linea => ({
          tipo: 'PRODUCTO' as const,
          id: linea.producto.idProducto,
          cantidad: linea.cantidad,
        })),
      }));

      const estado = (resultado.estado || '').toUpperCase();
      if (estado === 'PENDIENTE') {
        if (!resultado.referencia) throw new Error('SICAC no devolvió una referencia de pago.');
        if (this.metodoPago === 'QR') {
          const orderId = resultado.culqiOrderId || resultado.referencia;
          if (!orderId.startsWith('ord_')) throw new Error('SICAC no devolvió un ID de orden Culqi válido.');
          this.referenciaQrPendiente = resultado.referencia;
          this.culqiQrPendiente = orderId;
          this.montoQrPendiente = resultado.montoCentimos ?? Math.round(this.montoProducto * 100);
          const config = await firstValueFrom(this.pagoPasarelaService.obtenerConfiguracion());
          if (!config.publicKey) throw new Error('SICAC no tiene configurada la llave pública de Culqi.');
          await this.culqiCheckoutService.abrirCheckoutQr(
            config.publicKey, this.montoQrPendiente, this.email.trim(), orderId,
          );
        }
        this.estadoPago = 'Esperando confirmación del pago QR';
        if (!this.intervaloQr) void this.esperarPagoQr(resultado.referencia);
      } else if (estado === 'PAGADO') {
        this.limpiarCarritoComprado();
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
            this.intervaloQr = undefined;
            this.referenciaQrPendiente = null;
            this.culqiQrPendiente = null;
            this.montoQrPendiente = 0;
            this.limpiarCarritoComprado();
            this.estadoPago = 'Pago confirmado';
            await Swal.fire({ icon: 'success', title: 'Pago confirmado', text: 'Tu compra fue registrada correctamente.' });
            resolve();
          } else if (estado === 'RECHAZADO' || estado === 'EXPIRADO') {
            clearInterval(this.intervaloQr);
            this.intervaloQr = undefined;
            this.referenciaQrPendiente = null;
            this.culqiQrPendiente = null;
            this.montoQrPendiente = 0;
            this.estadoPago = estado === 'EXPIRADO' ? 'Orden expirada' : 'Pago rechazado';
            await Swal.fire({ icon: 'error', title: 'Pago no confirmado', text: resultado.mensaje || `Estado: ${estado}` });
            resolve();
          } else if (intentos >= 288) {
            clearInterval(this.intervaloQr);
            this.intervaloQr = undefined;
            this.referenciaQrPendiente = null;
            this.culqiQrPendiente = null;
            this.montoQrPendiente = 0;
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
    return this.lineasCompra.reduce(
      (total, linea) => total + Number(linea.producto.costoSoles || 0) * linea.cantidad,
      0,
    );
  }

  private limpiarCarritoComprado(): void {
    if (this.origenCarrito) localStorage.removeItem('sicac-carrito-accesorios');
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

  async redirigirAWhatsApp(): Promise<void> {
    if (!this.validarAceptacion()) return;
    if (!this.lineasCompra.length) {
      await Swal.fire({ icon: 'warning', title: 'Carrito vacío', text: 'Regresa a accesorios y agrega productos antes de continuar.' });
      return;
    }

    const ventana = window.open('', '_blank');
    try {
      await firstValueFrom(this.pagoPasarelaService.registrarAceptacionManual({
        tipoCheckout: 'PRODUCTO',
        referencias: this.lineasCompra.map(linea => ({ id: linea.producto.idProducto, cantidad: linea.cantidad })),
        aceptaTerminosCondiciones: this.aceptaTerminosCondiciones,
        aceptaPoliticaCambiosDevoluciones: this.aceptaPoliticaCambiosDevoluciones
      }));
      const telefono = '51918496515';
      const nombreProducto = this.productolista?.titulo || 'el producto';
      const mensaje = encodeURIComponent(`Hola, quiero más información y voy a enviar mis datos del pedido "${nombreProducto}"`);
      const url = `https://api.whatsapp.com/send?phone=${telefono}&text=${mensaje}`;
      if (ventana) ventana.location.href = url;
      else window.location.href = url;
    } catch {
      ventana?.close();
      await Swal.fire({ icon: 'error', title: 'No se pudo registrar la aceptación', text: 'Intenta nuevamente antes de continuar con el pago manual.' });
    }
  }

}