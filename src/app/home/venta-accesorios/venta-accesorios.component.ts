import { Component, inject, OnInit } from '@angular/core';
import { Producto } from '../../model/producto';
import { ProductoService } from '../../services/producto.service';
import { MatDialog } from '@angular/material/dialog';
import { MaterialModule } from '../../material/material.module';
import { CommonModule } from '@angular/common';
import { PageEvent } from '@angular/material/paginator';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { environment } from '../../../environments/environment';

interface LineaCarritoAccesorio {
  producto: Producto;
  cantidad: number;
}

@Component({
  selector: 'app-venta-accesorios',
  standalone: true,
  imports: [MaterialModule,CommonModule],
  templateUrl: './venta-accesorios.component.html',
  styleUrl: './venta-accesorios.component.css'
})
export class VentaAccesoriosComponent implements OnInit{
  private readonly telefonoWhatsApp = `51${environment.TELEFONO_EMPRESA.replace(/\s/g, '')}`;
  producto:Producto[] = [];
 
     productoPaginada: Producto[] = [];
     searchText: string = '';
     productoFiltrado: Producto[] = [];
     chips: { label: string; value: number; count: number; selected: boolean }[] = [];
    carrito: LineaCarritoAccesorio[] = [];


  redirigirAWhatsAppVA(): void {
    
    // Definir el número de teléfono o enlace de WhatsApp
    const telefono = this.telefonoWhatsApp;

    // Construir el enlace de WhatsApp
    let enlaceWhatsApp = `https://api.whatsapp.com/send?phone=${telefono}&text=Estoy interesado en consultar o adquirir un *accesorio*. ¿Podrían proporcionarme más detalles?`;

    // Redirigir al usuario a WhatsApp
    window.open(enlaceWhatsApp, '_blank');
  }

   // valores por defecto
    pageSize = 9;
    pageIndex = 0;
  
  
    readonly dialog = inject(MatDialog);
    private productoService = inject(ProductoService);
    private readonly router = inject(Router);

  ngOnInit(): void {

    this.productoService.findAll().subscribe(data => {
      const productosFiltradosTipo = data
        .filter(producto => producto.categoria?.idCategoria === 3)
        .filter(producto => producto.estadoProducto === 1)
        .sort((a, b) => b.idProducto - a.idProducto); 

      this.producto = productosFiltradosTipo;
      this.productoFiltrado = productosFiltradosTipo; // Inicialmente igual
      this.restaurarCarrito();
      this.setPaginado();


    });

    this.productoService.obtenerResumenProductoPorCategoria().subscribe(data => {
      this.chips=data
        .filter(item => item.idCategoria === 3)
        .map(item => ({
        label: item.nombreCategoria,
        value: item.idCategoria,
        count: item.totalPorCategoria,
        selected: false
      }));
    });

  }

  agregarAlCarrito(producto: Producto): void {
    const linea = this.carrito.find(item => item.producto.idProducto === producto.idProducto);
    if ((linea?.cantidad || 0) >= Number(producto.cantidad || 0)) {
      void Swal.fire({ icon: 'warning', title: 'Stock insuficiente', text: 'No hay más unidades disponibles de este producto.' });
      return;
    }
    if (linea) linea.cantidad++;
    else this.carrito.push({ producto, cantidad: 1 });
    this.guardarCarrito();
  }

  cambiarCantidad(idProducto: number, cambio: number): void {
    const linea = this.carrito.find(item => item.producto.idProducto === idProducto);
    if (!linea) return;
    const nuevaCantidad = linea.cantidad + cambio;
    if (nuevaCantidad < 1 || nuevaCantidad > Number(linea.producto.cantidad || 0)) return;
    linea.cantidad = nuevaCantidad;
    this.guardarCarrito();
  }

  quitarDelCarrito(idProducto: number): void {
    this.carrito = this.carrito.filter(item => item.producto.idProducto !== idProducto);
    this.guardarCarrito();
  }

  get cantidadCarrito(): number {
    return this.carrito.reduce((total, item) => total + item.cantidad, 0);
  }

  cantidadEnCarrito(idProducto: number): number {
    return this.carrito.find(item => item.producto.idProducto === idProducto)?.cantidad || 0;
  }

  get totalCarrito(): number {
    return this.carrito.reduce((total, item) => total + Number(item.producto.costoSoles || 0) * item.cantidad, 0);
  }

  irAlCheckout(): void {
    if (this.carrito.length === 0) return;
    void this.router.navigate(['/producto/detalle-pago/checkout-producto'], {
      state: {
        items: this.carrito.map(item => ({
          idProducto: item.producto.idProducto,
          cantidad: item.cantidad,
        })),
        origenCarrito: true,
      },
    });
  }

  private restaurarCarrito(): void {
    try {
      const datos = JSON.parse(localStorage.getItem('sicac-carrito-accesorios') || '[]') as { idProducto: number; cantidad: number }[];
      this.carrito = datos.flatMap(item => {
        const producto = this.producto.find(p => p.idProducto === Number(item.idProducto));
        if (!producto || Number(producto.cantidad) < 1) return [];
        const cantidad = Math.min(Math.max(1, Math.floor(Number(item.cantidad) || 1)), Number(producto.cantidad));
        return [{ producto, cantidad }];
      });
      this.guardarCarrito();
    } catch {
      this.carrito = [];
    }
  }

  private guardarCarrito(): void {
    try {
      localStorage.setItem('sicac-carrito-accesorios', JSON.stringify(
        this.carrito.map(item => ({ idProducto: item.producto.idProducto, cantidad: item.cantidad }))
      ));
    } catch {
      // El carrito sigue funcionando durante la sesión si el almacenamiento local no está disponible.
    }
  }

  setPaginado(): void {
    const start = this.pageIndex * this.pageSize;
    const end = start + this.pageSize;
    this.productoPaginada = this.productoFiltrado.slice(start, end);
  }

  clearSearch(): void {
    this.searchText = '';
    this.productoFiltrado = [...this.producto];
    this.setPaginado();
  }

  esProductoNuevo(fechaCreacion: string | Date): boolean {
    if (!fechaCreacion) return false;

    const fechaProducto = new Date(fechaCreacion);
    const fechaActual = new Date();

    // Restar 6 meses a la fecha actual
    const fechaLimite = new Date(fechaActual);
    fechaLimite.setMonth(fechaLimite.getMonth() - 6);

    return fechaProducto >= fechaLimite;
  }

  filtrarProductos(): void {
    const texto = this.searchText.toLowerCase().trim();
    // Obtener categoría seleccionada
    const categoriaSeleccionada = this.chips.find(chip => chip.selected);

    this.productoFiltrado = this.producto.filter(p => {
      const cumpleBusqueda = p.titulo?.toLowerCase().includes(texto) ||
        this.getPlainText(p.descripcion || '', 1000).toLowerCase().includes(texto);
      const cumpleCategoria = categoriaSeleccionada ? p.categoria?.idCategoria === categoriaSeleccionada.value : true;
      return cumpleBusqueda && cumpleCategoria;
    });

    this.pageIndex = 0; 
    this.setPaginado();
  }

  getPlainText(html: string, limit: number): string {
    const div = document.createElement('div');
    div.innerHTML = html;
    const text = div.textContent || div.innerText || '';
    return text.length > limit ? text.substring(0, limit) + '...' : text;
  }

  onPageChange(event: PageEvent): void {
        this.pageIndex = event.pageIndex;
        this.pageSize = event.pageSize;
        this.setPaginado();
      }

}
