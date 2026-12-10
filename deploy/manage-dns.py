#!/usr/bin/env -S python3 -B
"""Run only on WenAI; reuse its existing 1Panel DNS account without exporting credentials."""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import urllib.request

DOMAIN = 'chx-workshop.wenai.tech'
ADDRESS = '111.231.172.83'
STATE = Path('/etc/chx-workshop/dns.json')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['inspect', 'publish', 'rollback'])
    action = parser.parse_args().action
    os.umask(0o077)
    with sqlite3.connect('file:/opt/1panel/db/agent.db?mode=ro', uri=True) as db:
        row = db.execute('SELECT authorization FROM website_dns_accounts WHERE name=?',
                         ('wenai-cloudflare',)).fetchone()
    if not row:
        raise RuntimeError('Existing wenai-cloudflare account is missing; no changes made')
    auth = json.loads(row[0])

    def api(route, data=None, method=None):
        request = urllib.request.Request('https://api.cloudflare.com/client/v4' + route,
            data=json.dumps(data).encode() if data is not None else None,
            headers={'Authorization': 'Bearer ' + auth['apiKey'], 'Content-Type': 'application/json'},
            method=method)
        with urllib.request.urlopen(request, timeout=30) as response:
            result = json.load(response)
        if not result.get('success'):
            raise RuntimeError('Cloudflare rejected the DNS operation')
        return result['result']

    zones = api('/zones?name=wenai.tech')
    if len(zones) != 1:
        raise RuntimeError('Expected one wenai.tech zone')
    route = '/zones/' + zones[0]['id'] + '/dns_records'
    records = api(route + '?name=' + DOMAIN)
    fields = ['type', 'name', 'content', 'ttl', 'proxied']
    if action == 'inspect':
        print(json.dumps({'domain': DOMAIN, 'records': [{k: r[k] for k in fields} for r in records]}))
        return
    desired = {'type': 'A', 'name': DOMAIN, 'content': ADDRESS, 'ttl': 300, 'proxied': False}
    if action == 'publish':
        if records:
            if len(records) == 1 and all(records[0][k] == desired[k] for k in fields):
                print(json.dumps({'ok': True, 'changed': False, 'domain': DOMAIN}))
                return
            raise RuntimeError('Domain already has a different record; refusing to overwrite it')
        STATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with STATE.open('x') as state:
            json.dump({'zone': zones[0]['id'], 'intent': desired}, state)
        created = api(route, desired, 'POST')
        STATE.write_text(json.dumps({'zone': zones[0]['id'], 'created': created}, indent=2) + '\n')
        STATE.chmod(0o600)
        print(json.dumps({'ok': True, 'domain': DOMAIN, 'address': ADDRESS, 'changed': True}))
        return
    state = json.loads(STATE.read_text())
    if state['zone'] != zones[0]['id'] or 'created' not in state:
        raise RuntimeError('No confirmed owned record; inspect DNS before making changes')
    saved = state['created']
    if len(records) != 1 or records[0]['id'] != saved['id'] or any(records[0][k] != saved[k] for k in fields):
        raise RuntimeError('DNS differs from the owned deployment record; no deletion made')
    api(route + '/' + saved['id'], method='DELETE')
    print(json.dumps({'ok': True, 'removed_owned_record': DOMAIN}))


if __name__ == '__main__':
    main()
