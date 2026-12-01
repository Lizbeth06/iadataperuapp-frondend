import { Component, inject, LOCALE_ID, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { PageEvent } from '@angular/material/paginator';
import { RouterLink } from '@angular/router';
import { MaterialModule } from '../../../material/material.module';
import { Curso } from '../../../model/curso';
import { Listahorarios } from '../../../model/listahorarios';
import { CursoService } from '../../../services/curso.service';
import { ListahorariosService } from '../../../services/listahorarios.service';

@Component({
  selector: 'app-especializacion-lista',
  standalone: true,
  imports: [MaterialModule, CommonModule, RouterLink],
  templateUrl: './especializacion-lista.component.html',
  styleUrl: './especializacion-lista.component.css',
  providers: [
    { provide: LOCALE_ID, useValue: 'es' },
    DatePipe
  ]
})
export class EspecializacionListaComponent implements OnInit {
  cursos: Curso[] = [];
  cursoPaginada: Curso[] = [];
  locale = inject(LOCALE_ID);
  horariosPorCurso: { [idCurso: number]: Listahorarios[] } = {};
  pageSize = 6;
  pageIndex = 0;

  private cursoService = inject(CursoService);
  private datePipe = inject(DatePipe);
  private listahorariosService = inject(ListahorariosService);

  ngOnInit(): void {
    this.cursoService.findAll().subscribe(data => {
      this.cursos = data
        .filter(curso => curso.categoria.idCategoria === 5)
        .filter(curso => [1, 2, 3].includes(curso.estado))
        .sort((a, b) => b.idCurso - a.idCurso);

      this.setPaginado();

      this.cursos.forEach(curso => {
        this.listahorariosService.findByCursoId(curso.idCurso).subscribe(horarios => {
          this.horariosPorCurso[curso.idCurso] = horarios;
        });
      });
    });
  }

  formatHora(hora: Date | string): string {
    if (!hora) return '';

    if (hora instanceof Date) {
      if (isNaN(hora.getTime())) return '';
      return hora.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    return typeof hora === 'string' && hora.length >= 5 ? hora.slice(0, 5) : hora;
  }

  onPageChange(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.setPaginado();
  }

  setPaginado(): void {
    const start = this.pageIndex * this.pageSize;
    const end = start + this.pageSize;
    this.cursoPaginada = this.cursos.slice(start, end);
  }

  getStatus(fechaInicio: Date, fechaFinal: Date) {
    const currentDate = new Date();
    const startDate = new Date(fechaInicio);
    const endDate = new Date(fechaFinal);

    if (currentDate < startDate) {
      return {
        status: 'Próximamente',
        color: 'green',
        formattedDate: this.datePipe.transform(startDate, 'd MMMM yyyy')!
      };
    }

    if (currentDate >= startDate && currentDate <= endDate) {
      return { status: 'Ya inicializado', color: 'blue', formattedDate: '' };
    }

    if (currentDate > endDate) {
      return { status: 'Finalizado', color: 'gray', formattedDate: '' };
    }

    return { status: 'Indeterminado', color: 'gray', formattedDate: '' };
  }

  getTextoAccion(curso: Curso): string {
    const fechaFinal = new Date(curso.fechaFinal);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    fechaFinal.setHours(0, 0, 0, 0);

    return curso.estado === 3 || fechaFinal < hoy
      ? 'Certificarme'
      : 'Inscribirme';
  }
}
