{
  description = "Bellotto development environment";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "aarch64-darwin"
        "x86_64-darwin"
        "aarch64-linux"
        "x86_64-linux"
      ];
      forEachSystem = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      formatter = forEachSystem (
        pkgs:
        pkgs.writeShellScriptBin "bellotto-format-nix" ''
          exec ${nixpkgs.lib.getExe pkgs.nixfmt-tree} \
            --tree-root "''${PRJ_ROOT:-$PWD}" \
            --excludes .direnv,node_modules,dist --no-cache "$@"
        ''
      );
      devShells = forEachSystem (pkgs: {
        default = pkgs.mkShellNoCC {
          packages = [
            pkgs.nodejs_24
            pkgs.python312
            pkgs.bash
            pkgs.nixfmt
            pkgs.prettier
          ];
        };
      });
    };
}
