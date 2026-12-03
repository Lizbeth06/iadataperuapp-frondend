import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface LibroReclamacionesRequest {
  tipoDocumento: string;
  numeroDocumento: string;
  nombres: string;
  apellidos: string;
  domicilio: string;
  correo: string;
  telefono: string;
  tipoBienServicio: 'PRODUCTO' | 'SERVICIO';
  monto: number;
  descripcionBienServicio: string;
  tipoSolicitud: 'RECLAMO' | 'QUEJA';
  detalleSolicitud: string;
  pedido: string;
  menorEdad: boolean;
  nombreRepresentante: string;
  documentoRepresentante: string;
  aceptaDeclaracion: boolean;
}

export interface LibroReclamacionesResponse {
  idLibroReclamaciones: number;
}

@Injectable({ providedIn: 'root' })
export class LibroReclamacionesService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${environment.HOST}/api/libro-reclamaciones/registrar`;

  registrar(solicitud: LibroReclamacionesRequest): Observable<LibroReclamacionesResponse> {
    return this.http.post<LibroReclamacionesResponse>(this.endpoint, solicitud);
  }
}