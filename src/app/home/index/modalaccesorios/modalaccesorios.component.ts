import { Component } from '@angular/core';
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
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-modalaccesorios',
  standalone: true,
  imports: [CommonModule,MaterialModule, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  templateUrl: './modalaccesorios.component.html',
  styleUrl: './modalaccesorios.component.css'
})
export class ModalaccesoriosComponent {
  private readonly telefonoEmpresa = `+51${environment.TELEFONO_EMPRESA.replace(/\s/g, '')}`;
  redirigirAWhatsApp(): void {
    // Definir el número de teléfono o enlace de WhatsApp
    const telefono = this.telefonoEmpresa;

    // Construir el enlace de WhatsApp
    let enlaceWhatsApp = `https://wa.me/${telefono}`;

    // Redirigir al usuario a WhatsApp
    window.open(enlaceWhatsApp, '_blank');
  }

  realizarLlamada() {
    // Número de teléfono al que deseas llamar
    const numeroTelefono = this.telefonoEmpresa;

    // Utiliza la API de navegación para realizar la llamada
    window.open(`tel:${numeroTelefono}`, '_self');
  }
}
