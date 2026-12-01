import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EspecializacionListaComponent } from './especializacion-lista.component';

describe('EspecializacionListaComponent', () => {
  let component: EspecializacionListaComponent;
  let fixture: ComponentFixture<EspecializacionListaComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EspecializacionListaComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(EspecializacionListaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
