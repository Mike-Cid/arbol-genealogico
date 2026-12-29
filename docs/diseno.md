# Árbol de la familia Telleria: diseño

**Para qué:** que la familia vea el árbol y lo complete sin miedo a estropearlo.

## Quién puede hacer qué
| | Visitante | Familia | Admin |
|---|---|---|---|
| Ver el árbol y exportarlo | sí | sí | sí |
| Añadir y quitar personas y fotos | | sí | sí |
| Sugerir cambios en una ficha | | sí | |
| Editar fichas, importar, revisar sugerencias, restaurar copias | | | sí |

## Copias
- Antes de un cambio, si la última copia tiene 7 días o más, se guarda el estado actual. Sin cambios no hay copia.
- También antes de importar o restaurar. Se conservan las 12 últimas.
- Cada foto se guarda una vez, con su huella (hash) como nombre; las copias solo la citan.
- Una foto que ya no cita nadie se conserva 12 semanas más.

## Enfoques
1. **Copia semanal con fotos por hash (elegido):** poco espacio y 12 semanas de margen.
2. Copia en cada cambio: una tarde de retoques agota las 12.
3. Git o base de datos: más piezas que mantener para un árbol que cabe en un JSON.

## Almacenamiento
Todo (árbol, fotos, copias y sugerencias) pasa por `src/lib/storage.ts`: en R2 si están sus claves y, si no, en la carpeta `data/`.
Las escrituras se ordenan dentro de un solo proceso; al desplegar en varios hará falta escritura condicional en R2.

## Aspecto
Retratos redondos sobre fondo claro, unidos por ramas curvas.
- **Sangre:** retrato relleno, con un color por cada hijo de los fundadores. La familia política va en blanco, con borde gris y algo más pequeña.
- **Fallecidos:** una cruz pequeña delante del nombre y sus fechas debajo. De quien vive solo se ve el nombre.
- **Ramas:** con más de 30 personas se abren solo las primeras generaciones. Cada pareja tiene un botón con cuántos descendientes esconde.
- **Posición:** cada pareja va una fila por encima de sus hijos y centrada sobre ellos. «Desplegar todo» abre todas las ramas y «Contraer» vuelve a la vista inicial.
- **Selección:** se ilumina la línea directa y se atenúa el resto.

## Parejas y divorcios
Una pareja se añade desde la ficha de la persona con la que está. Al añadir a un hijo, elegir a uno de los padres pone también a su pareja; si no tiene, al guardar se ofrece añadirla. En esa misma ficha se marca o se deshace el divorcio.
Línea de puntos con doble barra, y «Divorcio» bajo el nombre de los dos, en lugar de las fechas. Una expareja sin hijos en común deja de dibujarse cuando hay una pareja nueva; su ficha sigue existiendo.

## Fotos
Al añadir una foto se elige «Solo» esa persona o «Añadir personas»: la vista se acerca a su familia y se toca en el árbol a todos los que salen. Después se encuadra. Se guarda lo encuadrado, no el original.
En la ficha van primero las fotos en las que sale solo y después de menos a más personas.
Al tocar una foto se abre a pantalla completa, con los nombres de quienes salen; se amplía, se recorre y se pasa a la siguiente.
El retrato del árbol es la foto elegida con «Establecer como foto de perfil» o, si no se ha elegido, la primera en la que sale solo. Una foto de varios aparece en la ficha de todos y solo es retrato si alguien la elige.
