import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment.development';

export interface ClienteOrdenPago {
  idTipoDocumento: number;
  nombres: string;
  apellidos?: string;
  apaterno?: string;
  amaterno?: string;
  email: string;
  telefono?: string;
  documento?: string;
}

export interface ResultadoOrdenPago {
  idOrdenPago?: number;
  numeroOrden?: string;
  referencia?: string;
  culqiOrderId?: string;
  estado: string;
  qrData?: string;
  idPago?: number;
  montoCentimos?: number;
  moneda?: string;
  mensaje?: string;
  username?: string;
  password?: string;
  cursosMatriculados?: number[];
  cuentaNueva?: boolean;
}

@Injectable({ providedIn: 'root' })
export class PagoPasarelaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.HOST}/api/pagos/pasarela`;

  obtenerConfiguracion(): Observable<{ publicKey: string }> {
    return this.http.get<{ publicKey: string }>(`${this.url}/configuracion`);
  }

  iniciarPago(request: {
    claveIdempotencia: string;
    metodo: 'QR' | 'TARJETACULQI';
    moneda: 'PEN' | 'USD';
    sourceId?: string;
    aceptaTerminosCondiciones: boolean;
    aceptaPoliticaCambiosDevoluciones: boolean;
    cliente: ClienteOrdenPago;
    items: { tipo: 'CURSO' | 'PRODUCTO'; id: number; cantidad: number }[];
  }): Observable<ResultadoOrdenPago> {
    return this.http.post<ResultadoOrdenPago>(this.url, request);
  }

  registrarAceptacionManual(request: {
    tipoCheckout: 'CURSO' | 'PRODUCTO';
    referencias: { id: number; cantidad: number }[];
    aceptaTerminosCondiciones: boolean;
    aceptaPoliticaCambiosDevoluciones: boolean;
  }): Observable<void> {
    return this.http.post<void>(`${this.url}/aceptacion-manual`, {
      ...request,
      referencias: JSON.stringify(request.referencias)
    });
  }

  consultarPago(referencia: string): Observable<ResultadoOrdenPago> {
    return this.http.get<ResultadoOrdenPago>(`${this.url}/${encodeURIComponent(referencia)}`);
  }

  obtenerCredenciales(referencia: string): Observable<ResultadoOrdenPago> {
    return this.http.get<ResultadoOrdenPago>(`${this.url}/credenciales/${encodeURIComponent(referencia)}`);
  }
}
