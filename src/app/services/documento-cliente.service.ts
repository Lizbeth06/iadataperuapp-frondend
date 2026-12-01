import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, map } from 'rxjs';
import { Persona } from '../model/persona';
import { Tipodocumento } from '../model/tipodocumento';
import { PersonaService } from './persona.service';
import { RucService } from './ruc.service';
import { TipodocumentoService } from './tipodocumento.service';

export interface DatosDocumentoCliente {
  nombres: string;
  apaterno: string;
  amaterno: string;
  correo?: string;
  telefono?: string;
}

@Injectable({ providedIn: 'root' })
export class DocumentoClienteService {
  private readonly personaService = inject(PersonaService);
  private readonly rucService = inject(RucService);
  private readonly tipodocumentoService = inject(TipodocumentoService);

  obtenerTipos(): Observable<Tipodocumento[]> {
    return this.tipodocumentoService.findAll().pipe(
      map(tipos => tipos.filter(tipo => [1, 2, 3].includes(tipo.idTipoDocumento)))
    );
  }

  async buscar(tipoDocumento: number, documento: string): Promise<DatosDocumentoCliente | null> {
    const personas = await firstValueFrom(
      this.personaService.findTipodocByNumdoc(tipoDocumento, documento)
    );
    const persona = Array.isArray(personas) ? personas[0] : personas;
    if (persona) return this.desdePersona(persona);

    if (tipoDocumento === 1) {
      const resultado = await firstValueFrom(this.rucService.consultarDni(documento));
      if (resultado.success === false) return null;
      return {
        nombres: resultado.nombres || '',
        apaterno: resultado.apellidoPaterno || '',
        amaterno: resultado.apellidoMaterno || '',
      };
    }

    if (tipoDocumento === 3) {
      const resultado = await firstValueFrom(this.rucService.consultarRUC(documento));
      if (resultado?.success === false) return null;
      return {
        nombres: resultado?.razonSocial || resultado?.nombres || '',
        apaterno: resultado?.apellidoPaterno || '',
        amaterno: resultado?.apellidoMaterno || '',
      };
    }

    return null;
  }

  private desdePersona(persona: Persona): DatosDocumentoCliente {
    return {
      nombres: persona.nombres || '',
      apaterno: persona.apaterno || '',
      amaterno: persona.amaterno || '',
      correo: persona.correo || '',
      telefono: persona.telefono || '',
    };
  }
}