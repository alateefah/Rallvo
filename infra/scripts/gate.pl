#!/usr/bin/env perl
# Forbidden-construct gate for one Terraform file. Prints one message per violation; exit 1 if any.
# Usage: perl gate.pl <file.tf | file.tf.json>
use strict;
use warnings;

my $file = shift or die "usage: gate.pl <file>\n";
open(my $fh, '<', $file) or die "cannot open $file: $!\n";
my $src = do { local $/; <$fh> };
close $fh;

my @forbidden = qw(aws_secretsmanager_secret_version random_password aws_nat_gateway);
my $bad = 0;
my $json = $file =~ /\.tf\.json$/;

if (!$json) {
    $src =~ s{/\*.*?\*/}{}gs;      # block comments
    $src =~ s{^\s*(?:\#|//).*$}{}gm; # whole-line comments
    $src =~ s{\s(?:\#|//)[^"\n]*$}{}gm; # trailing comments (no quote after the marker)
}

for my $t (@forbidden) {
    if ($json) {
        if ($src =~ /"\Q$t\E"\s*:\s*\{/) { print "forbidden resource: $t (in $file)\n"; $bad = 1; }
    } elsif ($src =~ /^\s*(?:resource|data|ephemeral)\s+"\Q$t\E"/m) {
        print "forbidden resource: $t (in $file)\n"; $bad = 1;
    }
}

# Modules must be local: no registry or git sources (they can hide a NAT gateway).
if ($json) {
    while ($src =~ /"source"\s*:\s*"([^"]*)"/g) {
        if ($1 !~ m{^\.\.?/}) { print "forbidden non-local module source '$1' (in $file)\n"; $bad = 1; }
    }
} else {
    while ($src =~ /^\s*module\s+"[^"]+"\s*\{(.*?)^\}/gms) {
        my $body = $1;
        if ($body =~ /^\s*source\s*=\s*"([^"]*)"/m) {
            if ($1 !~ m{^\.\.?/}) { print "forbidden non-local module source '$1' (in $file)\n"; $bad = 1; }
        } else {
            print "forbidden module without a literal local source (in $file)\n"; $bad = 1;
        }
    }
}
exit $bad;
