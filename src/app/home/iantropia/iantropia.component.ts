import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { MaterialModule } from '../../material/material.module';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-iantropia',
  standalone: true,
  imports: [MaterialModule,CommonModule],
  templateUrl: './iantropia.component.html',
  styleUrl: './iantropia.component.css'
})
export class IantropiaComponent {
  private readonly telefonoWhatsApp = `51${environment.TELEFONO_EMPRESA.replace(/\s/g, '')}`;

  redirigirAWhatsAppPlan1(): void {
    const telefono = this.telefonoWhatsApp;
    let enlaceWhatsApp = `https://api.whatsapp.com/send?phone=${telefono}&text=Hola, ¿podrían proporcionarme información sobre el *Plan Básico* de Facturación Electrónica?`;
    window.open(enlaceWhatsApp, '_blank');
  }

  redirigirAWhatsAppPlan2(): void {
    const telefono = this.telefonoWhatsApp;
    let enlaceWhatsApp = `https://api.whatsapp.com/send?phone=${telefono}&text=Hola, ¿podrían proporcionarme información sobre el *Plan Emprendedor* de Facturación Electrónica?`;
    window.open(enlaceWhatsApp, '_blank');
  }

  redirigirAWhatsAppPlan3(): void {
    const telefono = this.telefonoWhatsApp;
    let enlaceWhatsApp = `https://api.whatsapp.com/send?phone=${telefono}&text=Hola, ¿podrían proporcionarme información sobre el *Plan Empresial* de Facturación Electrónica?`;
    window.open(enlaceWhatsApp, '_blank');
  }
}
