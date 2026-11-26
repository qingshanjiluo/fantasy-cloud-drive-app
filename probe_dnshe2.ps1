$env:NO_PROXY = "*"; $env:HTTP_PROXY = ""; $env:HTTPS_PROXY = ""
$qs = "index.php?m=domain_hub&endpoint=subdomains&action=list"
$baseList = @(
  "https://api005.dnshe.com/$qs",
  "https://api.dnshe.com/$qs"
)
$pairs = @(
  @{ n = "G1"; k = "73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af"; s = "cfsd_f04f001721ca9a166e76de31dcf0bc29" },
  @{ n = "G2"; k = "ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"; s = "cfsd_fd26721abd26fa675e6a677768ae8df" },
  @{ n = "G3"; k = "de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"; s = "cfsd_73d670065bc23c1ad0e5e8bb0c19dd16" }
)
foreach ($b in $baseList) {
  foreach ($p in $pairs) {
    try {
      $h = @{ "X-API-Key" = $p.k; "X-API-Secret" = $p.s }
      $r = Invoke-WebRequest -Uri $b -Headers $h -Method Get -TimeoutSec 20 -UseBasicParsing
      Write-Output "HIT [$b] [$($p.n)] $($r.StatusCode): $($r.Content.Substring(0, [Math]::Min(200, $r.Content.Length)))"
    } catch {
      $code = "none"
      if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
      Write-Output "[$b] [$($p.n)] dual=$code"
    }
  }
}
