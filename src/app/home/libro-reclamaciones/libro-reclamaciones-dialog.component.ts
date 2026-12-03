import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { MaterialModule } from '../../material/material.module';
import { Tipodocumento } from '../../model/tipodocumento';
import { DocumentoClienteService } from '../../services/documento-cliente.service';
import { LibroReclamacionesRequest, LibroReclamacionesService } from '../../services/libro-reclamaciones.service';
import { TipodocumentoService } from '../../services/tipodocumento.service';

@Component({
  selector: 'app-libro-reclamaciones',
  standalone: true,
  imports: [CommonModule, MaterialModule, RouterLink],
  templateUrl: './libro-reclamaciones-dialog.component.html',
  styleUrl: './libro-reclamaciones-dialog.component.css'
})
export class LibroReclamacionesDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly tipodocumentoService = inject(TipodocumentoService);
  private readonly documentoClienteService = inject(DocumentoClienteService);
  private readonly libroReclamacionesService = inject(LibroReclamacionesService);

  tiposDocumento: Tipodocumento[] = [];
  enviando = false;
  readonly form = this.fb.group({
    tipoDocumento: ['01', Validators.required],
    numeroDocumento: ['', [Validators.required, Validators.pattern(/^\d{8}$/)]],
    nombres: ['', [Validators.required, Validators.maxLength(150)]],
    apellidos: ['', [Validators.required, Validators.maxLength(150)]],
    domicilio: ['', [Validators.required, Validators.maxLength(250)]],
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    telefono: ['', [Validators.required, Validators.maxLength(30)]],
    tipoBienServicio: ['PRODUCTO', Validators.required],
    monto: [0, [Validators.required, Validators.min(0)]],
    descripcionBienServicio: ['', [Validators.required, Validators.maxLength(2000)]],
    tipoSolicitud: ['RECLAMO', Validators.required],
    detalleSolicitud: ['', [Validators.required, Validators.maxLength(2000)]],
    pedido: ['', [Validators.required, Validators.maxLength(2000)]],
    menorEdad: [false],
    nombreRepresentante: [''],
    documentoRepresentante: [''],
    aceptaDeclaracion: [false, Validators.requiredTrue]
  });

  ngOnInit(): void {
    this.tipodocumentoService.findAll().subscribe(tipos => {
      this.tiposDocumento = tipos.filter(tipo => ['01', '03'].includes(tipo.codigo || ''));
    });
    this.form.controls.tipoDocumento.valueChanges.subscribe(tipo => this.actualizarValidacionDocumento(tipo || '01'));
    this.form.controls.menorEdad.valueChanges.subscribe(menor => this.actualizarValidacionRepresentante(!!menor));
  }

  async consultarDocumento(): Promise<void> {
    const codigo = this.form.controls.tipoDocumento.value || '01';
    const tipo = this.tiposDocumento.find(item => item.codigo === codigo);
    const documento = this.form.controls.numeroDocumento.value?.trim() || '';
    const control = this.form.controls.numeroDocumento;
    control.markAsTouched();
    if (!tipo || control.invalid || !documento) return;

    try {
      const datos = await this.documentoClienteService.buscar(tipo.idTipoDocumento, documento);
      if (datos) {
        this.form.patchValue({
          nombres: datos.nombres,
          apellidos: `${datos.apaterno} ${datos.amaterno}`.trim(),
          correo: datos.correo || this.form.controls.correo.value,
          telefono: datos.telefono || this.form.controls.telefono.value
        });
      }
    } catch {
      Swal.fire({ icon: 'info', title: 'Consulta no disponible', text: 'Puedes completar tus datos manualmente.' });
    }
  }

  async registrar(): Promise<void> {
    if (this.form.invalid || this.enviando) {
      this.form.markAllAsTouched();
      return;
    }

    this.enviando = true;
    const solicitud = this.form.getRawValue() as LibroReclamacionesRequest;
    try {
      const resultado = await firstValueFrom(this.libroReclamacionesService.registrar(solicitud));
      await Swal.fire({
        icon: 'success',
        title: 'Registro recibido',
        text: `Tu solicitud quedó registrada con el número ${resultado.idLibroReclamaciones}.`,
        confirmButtonText: 'Aceptar'
      });
      this.form.reset({
        tipoDocumento: '01',
        tipoBienServicio: 'PRODUCTO',
        monto: 0,
        tipoSolicitud: 'RECLAMO',
        menorEdad: false,
        aceptaDeclaracion: false,
        numeroDocumento: '',
        nombres: '',
        apellidos: '',
        domicilio: '',
        correo: '',
        telefono: '',
        descripcionBienServicio: '',
        detalleSolicitud: '',
        pedido: '',
        nombreRepresentante: '',
        documentoRepresentante: ''
      });
    } catch {
      Swal.fire({ icon: 'error', title: 'No se pudo registrar', text: 'Intenta nuevamente en unos minutos.' });
    } finally {
      this.enviando = false;
    }
  }

  private actualizarValidacionDocumento(codigo: string): void {
    const control = this.form.controls.numeroDocumento;
    control.setValidators(codigo === '01'
      ? [Validators.required, Validators.pattern(/^\d{8}$/)]
      : [Validators.required, Validators.pattern(/^[A-Za-z0-9]{6,15}$/)]);
    control.updateValueAndValidity();
  }

  private actualizarValidacionRepresentante(esMenor: boolean): void {
    const nombre = this.form.controls.nombreRepresentante;
    const documento = this.form.controls.documentoRepresentante;
    nombre.setValidators(esMenor ? [Validators.required, Validators.maxLength(150)] : []);
    documento.setValidators(esMenor ? [Validators.required, Validators.maxLength(20)] : []);
    nombre.updateValueAndValidity();
    documento.updateValueAndValidity();
  }
}