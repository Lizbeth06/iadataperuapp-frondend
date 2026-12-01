import { Component, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { MaterialModule } from '../../material/material.module';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { FormBuilder, FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { validarInput, ValidationType } from '../../util/validaciones.util';
import { CertificadoService } from '../../services/certificado.service';
import { MatTableDataSource } from '@angular/material/table';
import { ListaCertificado } from '../../model/certificado';
import { ListaConstancia } from '../../model/constancia';
import { ConstanciaService } from '../../services/constancia.service';
import { Observable } from 'rxjs';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-micertificado',
  standalone: true,
  imports: [MaterialModule,FormsModule,ReactiveFormsModule,MatIconModule],
  templateUrl: './micertificado.component.html',
  styleUrl: './micertificado.component.css'
})
export class MicertificadoComponent {

  constructor(
    private formBuilder:FormBuilder
  ) {
    this.buildForm();
  }
  private certificadoService=inject(CertificadoService);
  private constanciaService=inject(ConstanciaService);
  
  formDocumento: FormGroup;
  tipodocumento: string="";
  docImprimir: string="";
  busquedaRealizada = false;
  cargandoResultados = false;
  docSeleccionado: number = 0;
  displayedColumns: string[] = ['id', 'curso','codigo','accion'];
  constanciaColumns: string[] = ['id','nombre','codigo','accion'];
  dataCertificado = new MatTableDataSource<ListaCertificado>([]);
  dataConstancia = new MatTableDataSource<ListaConstancia>([]);
  
  private buildForm() {
    this.formDocumento = this.formBuilder.group({
      imprimirdoc: ['', [Validators.required]],
      tipodocumento: ['', [Validators.required]],
      dni: ['', [ Validators.pattern(/^[0-9]{8}$/)]],
      carnet: ['', [Validators.pattern(/^[0-9]{12}$/)]],
      pass: ['', [ Validators.pattern(/^[a-zA-Z0-9]{6,12}$/)]],
    })
  }
  changeTipoDoc() {
    this.tipodocumento = String(this.formDocumento?.get('tipodocumento')?.value ?? '');
    this.formDocumento.patchValue({ dni: '', carnet: '', pass: '' });
    this.limpiarResultados();
  }
  changeImprimir() {
    this.docImprimir = String(this.formDocumento?.get('imprimirdoc')?.value ?? '');
    this.limpiarResultados();
  }
  getDocImprimir() {
    const tipo = Number(this.formDocumento.get('tipodocumento')?.value);
    const nombreControl = tipo === 1 ? 'dni' : tipo === 2 ? 'carnet' : tipo === 4 ? 'pass' : '';
    const controlDocumento = nombreControl ? this.formDocumento.get(nombreControl) : null;
    const numeroDoc = String(controlDocumento?.value ?? '').trim();

    if (!this.formDocumento.get('imprimirdoc')?.value || !nombreControl || !numeroDoc || controlDocumento?.invalid) {
      controlDocumento?.markAsTouched();
      void Swal.fire({ icon: 'warning', title: 'Datos incompletos', text: 'Selecciona el documento a imprimir, el tipo de identificación y un número válido.' });
      return;
    }

    this.limpiarResultados();
    this.cargandoResultados = true;
    const consulta = Number(this.formDocumento.get('imprimirdoc')?.value) === 2
      ? this.certificadoService.getCertificadoxdoc(numeroDoc)
      : this.constanciaService.getConstanciaxdoc(numeroDoc);

    consulta.subscribe({
      next: respuesta => {
        this.crearTabla((respuesta.body || []) as ListaCertificado[] | ListaConstancia[]);
        this.busquedaRealizada = true;
        this.cargandoResultados = false;
      },
      error: () => {
        this.cargandoResultados = false;
        void Swal.fire({ icon: 'error', title: 'No se pudo realizar la búsqueda', text: 'Verifica tu conexión e inténtalo nuevamente.' });
      },
    });
  }

  private limpiarResultados(): void {
    this.busquedaRealizada = false;
    this.dataCertificado.data = [];
    this.dataConstancia.data = [];
  }

  crearTabla(data: (ListaCertificado | ListaConstancia)[]): void {
    if (Number(this.formDocumento.get('imprimirdoc')?.value) === 1) {
      this.dataConstancia.data = data as ListaConstancia[];
    } else {
      this.dataCertificado.data = data as ListaCertificado[];
    }
  }
  //mostrando pdf
  viewCertificadoPdf(id:number){
    this.abrirPdf(this.certificadoService.generarPdfCertificado(id), `certificado-${id}`);
  }
  viewConstanciaPdf(id:number){
    this.abrirPdf(this.constanciaService.generarPdfConstancia(id), `constancia-${id}`);
  }

  private abrirPdf(request: Observable<Blob>, nombreArchivo: string): void {
    const ventanaPdf = window.open('', '_blank');
    if (ventanaPdf) {
      ventanaPdf.document.title = 'Generando documento';
      ventanaPdf.document.body.textContent = 'Generando PDF...';
    }

    request.subscribe({
      next: archivo => {
        if (!archivo?.size) {
          ventanaPdf?.close();
          void Swal.fire({ icon: 'error', title: 'PDF vacío', text: 'No se recibió contenido para este documento.' });
          return;
        }

        const pdf = new Blob([archivo], { type: 'application/pdf' });
        const url = URL.createObjectURL(pdf);
        if (ventanaPdf) {
          ventanaPdf.location.replace(url);
        } else {
          const enlace = document.createElement('a');
          enlace.href = url;
          enlace.download = `${nombreArchivo}.pdf`;
          enlace.click();
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
      },
      error: () => {
        ventanaPdf?.close();
        void Swal.fire({
          icon: 'error',
          title: 'No se pudo generar el PDF',
          text: 'Verifica tu conexión e inténtalo nuevamente. Si el problema continúa, contacta con soporte.',
        });
      },
    });
  }
  //Limite de ingresar solo numeros en un input
  validarNumeros(event:KeyboardEvent, type:ValidationType) {
    validarInput(event,type);
  }
  mostrarTabla():boolean{
    return this.busquedaRealizada;
  }
}
