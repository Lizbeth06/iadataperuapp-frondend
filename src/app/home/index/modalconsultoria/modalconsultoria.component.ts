import { Component, inject } from '@angular/core';
import {
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MaterialModule } from '../../../material/material.module';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AgendarFormComponent } from '../../agendar/agendar-form/agendar-form.component';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-modalconsultoria',
  standalone: true,
  imports: [CommonModule,MaterialModule, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  templateUrl: './modalconsultoria.component.html',
  styleUrl: './modalconsultoria.component.css'
})
export class ModalconsultoriaComponent {
  private readonly telefonoWhatsApp = `51${environment.TELEFONO_EMPRESA.replace(/\s/g, '')}`;
  redirigirAWhatsAppConsultarCS(): void {
    const telefono = this.telefonoWhatsApp;
    let enlaceWhatsApp = `https://api.whatsapp.com/send?phone=${telefono}&text=Hola, estoy interesado en recibir detalles sobre los *servicios de consultoría en soluciones empresariales y documentos digitales* que tienen disponibles`;
    window.open(enlaceWhatsApp, '_blank');
  }

  redirigirAWhatsAppARCS(): void {
    const telefono = this.telefonoWhatsApp;
    let enlaceWhatsApp = `https://api.whatsapp.com/send?phone=${telefono}&text=Hola, me gustaría *agendar una reunión* para hablar sobre la *consultoría en soluciones empresariales con documentos digitales* que necesito para mi negocio o empresa`;
    window.open(enlaceWhatsApp, '_blank');
  }

  readonly dialog = inject(MatDialog);

  openDialogAgendar(idProducto: number, tipomensaje: number): void {
      this.dialog.open(AgendarFormComponent, {
        width: '1500px',
        backdropClass: '',
        disableClose: false,
        data: {
          idProducto: idProducto,
          tipomensaje: tipomensaje
        }
      });
    }

}
