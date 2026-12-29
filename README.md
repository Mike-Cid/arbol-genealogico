# Árbol de la familia Telleria

```bash
npm install
cp .env.example .env   # solo la primera vez: rellena contraseñas y SESSION_SECRET
npm run dev            # http://localhost:3000
```

`npm test` pasa las pruebas. El árbol, las fotos y las copias están en `data/`, fuera de git.
Quién puede hacer qué y cómo funcionan las copias: [docs/diseno.md](docs/diseno.md).

`/api/health` responde 200 si la web funciona y llega a sus datos, y 503 si no.

## Guardar en Cloudflare R2

1. En Cloudflare, crea un bucket privado en R2 y un token de API con permiso «Object Read & Write» solo para él.
2. Rellena `R2_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` en `.env`.
3. `npm run subir-datos` copia lo que haya en `data/`. Se niega si en R2 ya hay un árbol.
4. Reinicia la web. Sin esas claves, vuelve a usar `data/`.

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
- `portrait` es la huella de la foto de perfil elegida; vacío, se usa la primera en la que sale solo.
- `photos` contiene las huellas de fotos ya subidas. El JSON no lleva las imágenes dentro.
