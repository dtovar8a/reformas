// .zip hecho con Compress-Archive (PowerShell 7) de una carpeta «Piso Íñigo» con proyecto.json y
// borrador.json (y versiones/ vacía), para comprobar que se leen los .zip de otros programas.

export const COMPRESS_ARCHIVE_ZIP: string =
  'UEsDBBQAAAgAAEJ5ll0AAAAAAAAAAAAAAAAXAAAAUGlzbyDDjcOxaWdvL3ZlcnNpb25lcy9QSwMEFAAACAgAQnmWXVT4g7/AAAAA' +
  'NwEAABoAAABQaXNvIMONw7FpZ28vYm9ycmFkb3IuanNvbkWPTWrDQAxG7/KtlSA7kMWco3TR3Tge2yLjGXd+cErw3YscNwUhJJ70' +
  'hJ4YYpptgWkIi7cB5okQe5e1sJqkh4EF4QHDhB8Y3gjdG3UvdOE/uBFW6/1uWN9jK0h9u6k71sokt3twOcM0TJicjFOBaa9MuEvQ' +
  'tWI7+a4Oao2LCxJGFW+EFON8lENNQUpN7mjloc0Bc0n19g/HFOuyI/3CZvfpUpYYYEL1njDHXgZxervl9nri5sTtR8OGNc7M/IXt' +
  'F1BLAwQUAAAICABCeZZdsyw96IkAAACxAAAAGgAAAFBpc28gw43DsWlnby9wcm95ZWN0by5qc29uZcwxCgIxFIThq4Sps/KyhUVa' +
  'a8HCykaem+wSTPIkmwVFPIKH8Qx7MUkpwlQ/H/PEKCVxhTUawcHidh7DHRqZk4fFIcyi1vf6CZNAg50rfp5hseMYvdrzQ4oyzUv1' +
  'rUNjKJ6rb2c99duOTEfmaMhS24aITtBI4sIYflX/py48XKciS3aweYnx9QVQSwECFAAUAAAIAABCeZZdAAAAAAAAAAAAAAAAFwAA' +
  'AAAAAAAAAAAAAAAAAAAAUGlzbyDDjcOxaWdvL3ZlcnNpb25lcy9QSwECFAAUAAAICABCeZZdVPiDv8AAAAA3AQAAGgAAAAAAAAAA' +
  'AAAAAAA1AAAAUGlzbyDDjcOxaWdvL2JvcnJhZG9yLmpzb25QSwECFAAUAAAICABCeZZdsyw96IkAAACxAAAAGgAAAAAAAAAAAAAA' +
  'AAAtAQAAUGlzbyDDjcOxaWdvL3Byb3llY3RvLmpzb25QSwUGAAAAAAMAAwDVAAAA7gEAAAAA';

export const compressArchiveZip = (): Uint8Array => Uint8Array.from(atob(COMPRESS_ARCHIVE_ZIP), (c) => c.charCodeAt(0));
