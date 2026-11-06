'use client';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Rows } from './shared';
import { BrandSettings } from './brand-settings';
import type { ViewContext } from './shared';

export function SettingsView(ctx: ViewContext) {
  const { ops, saving, can, open, run, fiscal, apiFactReady, mailReady, reload, notice } = ctx;
  return (
    <Tabs defaultValue="empresa">
      <TabsList>
        <TabsTrigger value="empresa">Empresa</TabsTrigger>
        <TabsTrigger value="usuarios">Usuarios y roles</TabsTrigger>
        <TabsTrigger value="integraciones">Integraciones</TabsTrigger>
      </TabsList>
      <TabsContent value="empresa">
        <section className="panel simple-panel">
          <div className="section-heading">
            <h2>Datos de la empresa</h2>
            <Button
              disabled={saving || !can('Empresa')}
              onClick={() => open('Empresa')}
            >
              Editar configuración
            </Button>
          </div>
          <Rows
            heads={['Dato', 'Valor']}
            rows={[
              ['Razón social', ops.company.name],
              ['RUC', ops.company.ruc || 'Sin configurar'],
              ['Dirección', ops.company.address || 'Sin configurar'],
              ['Almacén', ops.company.warehouse],
              ['Moneda', ops.company.currency],
              ['Serie referencial', ops.company.series],
              ['Impuesto referencial', ops.company.tax + '%'],
            ]}
          />
        </section>
        <BrandSettings company={ops.company} canEdit={can('Empresa')} saving={saving} onEdit={() => open('Empresa')} reload={reload} notice={notice} />
      </TabsContent>
      <TabsContent value="usuarios">
        <section className="panel">
          <div className="section-heading">
            <h2>Usuarios y roles</h2>
            <Button
              disabled={saving || !can('Usuario')}
              onClick={() => open('Usuario')}
            >
              <Plus size={16} />
              Nuevo usuario
            </Button>
          </div>
          <Rows
            heads={['Nombre', 'Correo', 'Rol', 'Estado', '']}
            rows={ops.users.map((x) => [
              x.name,
              x.email,
              x.role,
              x.state,
              <div key="cell-36536" className="row-actions">
                <Button
                  variant="ghost"
                  disabled={saving || !can('Usuario')}
                  onClick={() => open('Usuario', x.id)}
                >
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  disabled={x.id === 'owner'}
                  onClick={() => void run('Estado usuario', x.id)}
                >
                  {x.state === 'Activo' ? 'Desactivar' : 'Activar'}
                </Button>
              </div>,
            ])}
          />
          <p className="table-footer">
            Los permisos se validan en el servidor para cada operación.
          </p>
        </section>
      </TabsContent>
      <TabsContent value="integraciones">
        <section className="panel simple-panel">
          <h2>Conexiones y documentos</h2>
          <Rows
            heads={['Integración', 'Estado']}
            rows={[
              ['Inicio de sesión', process.env.NEXT_PUBLIC_VEGA_LOCAL === '1' ? (process.env.NEXT_PUBLIC_VEGA_CLOUD === '1' ? 'Correo y contraseña · servidor en la nube' : 'Correo y contraseña · sesión local') : 'ChatGPT · identidad verificada'],
              ['Envío de correo', mailReady ? 'Configurado · los documentos se envían con el PDF adjunto' : 'Sin configurar en el servidor (SMTP_URL y MAIL_FROM)'],
              [
                'Documentos PDF',
                'Generación, almacenamiento y descarga disponibles',
              ],
              ['SUNAT / proveedor electrónico', apiFactReady ? 'ApiFact · entorno de pruebas (beta)' : 'ApiFact sin configurar en el servidor'],
              ['Base de datos', 'PostgreSQL · datos aislados por empresa'],
              ['Firma y fotografías', 'Guardadas en el almacenamiento privado de documentos'],
              [
                'Exportación de datos',
                'CSV disponible · no sustituye un respaldo completo',
              ],
            ]}
          />
        </section>
        {fiscal}
      </TabsContent>
    </Tabs>
  );
}
