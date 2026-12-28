# Árbol de la familia Telleria

```bash
npm install
cp .env.example .env   # solo la primera vez: rellena contraseñas y SESSION_SECRET
npm run dev            # http://localhost:3000
```

`npm test` pasa las pruebas. El árbol, las fotos y las copias están en `data/`, fuera de git.
Quién puede hacer qué y cómo funcionan las copias: [docs/diseno.md](docs/diseno.md).

## Formato del JSON

Ejemplos inventados en `examples/`: `telleria-ejemplo.json` (18 personas) y `telleria-6-generaciones.json` (196).

```json
{
  "people": [
    { "id": "ignacio", "firstName": "Ignacio", "lastName": "Telleria Lasa", "birthDate": "1921-03-14", "partners": ["carmen"] },
    { "id": "carmen", "firstName": "Carmen" },
    { "id": "jose", "firstName": "José", "parents": ["ignacio", "carmen"] }
  ]
}
```

- Solo `id` y `firstName` son obligatorios. También hay `deathDate`, `birthPlace`, `notes` y `photos`.
- Las fechas pueden ser `AAAA`, `AAAA-MM` o `AAAA-MM-DD`.
- `parents` admite dos personas. Dos personas con un hijo en común quedan como pareja.
- `divorced` lista las parejas de las que esa persona se divorció; deben estar también en `partners`.
- `founder` (al lado de `people`) es de quién se cuenta la familia de sangre. Si falta, se toma a quien más descendientes tiene.
- `photos` contiene las huellas de fotos ya subidas. El JSON no lleva las imágenes dentro.
