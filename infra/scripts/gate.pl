#!/usr/bin/env perl
# Forbidden-construct gate for one Terraform file. Prints one message per violation; exit 1 if any.
# Usage: perl gate.pl <file.tf | file.tf.json>
use strict;
use warnings;

my $file = shift or die "usage: gate.pl <file>\n";
open(my $fh, '<', $file) or die "cannot open $file: $!\n";
my $src = do { local $/; <$fh> };
close $fh;

my @forbidden = qw(aws_secretsmanager_secret_version random_password aws_nat_gateway aws_security_group_rule);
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

# Security-group rules and routes may only be declared in the network module's main.tf, under the
# existing names, so the network module's tests (which enumerate local.sg_rules) see every rule.
my %allowed = (
    aws_vpc_security_group_ingress_rule => 'this',
    aws_vpc_security_group_egress_rule  => 'this',
    aws_route                           => 'public_internet',
);
my $is_network = $file =~ m{(?:^|/)infra/modules/network/main\.tf$};
for my $t (sort keys %allowed) {
    my @names;
    if ($json) {
        push @names, '(json)' if $src =~ /"\Q$t\E"\s*:\s*\{/;
    } else {
        while ($src =~ /^\s*resource\s+"\Q$t\E"\s+"([^"]+)"/mg) { push @names, $1; }
    }
    for my $n (@names) {
        if (!$is_network) {
            print "forbidden resource: $t.$n outside infra/modules/network/main.tf (in $file)\n"; $bad = 1;
        } elsif ($n ne $allowed{$t}) {
            print "forbidden resource name: $t.$n (only '$allowed{$t}' is allowed; add rules to local.sg_rules) (in $file)\n"; $bad = 1;
        }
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
