# -*- coding: utf-8 -*-
"""Exercise vehicle name colors and settings using the actual Python 2 functions."""
from __future__ import print_function

import ast
import copy
import json
import os
import sys
import unittest


def vehicle(int_cd, premium=False, reward=False, collectible=False, elite=False):
    return type('Vehicle', (), {'intCD': int_cd, 'isPremium': premium,
                               'isSpecial': reward, 'isCollectible': collectible,
                               'isElite': elite})()


class NameColorsTest(unittest.TestCase):
    def setUp(self):
        with open(SOURCE_PATH, 'rb') as source:
            tree = ast.parse(source.read(), SOURCE_PATH)
        functions = set(('_normalize_name_color', '_name_color_config',
                         '_vehicle_name_color_category', '_build_name_colors',
                         '_deep_merge', '_migrate_config', '_on_settings_changed',
                         '_settings_filter_enabled', '_invalidate_render_cache',
                         '_settings_labels', '_settings_language', '_build_payload'))
        constants = set(('DEFAULT_CONFIG', 'NAME_COLOR_CATEGORIES', 'FILTER_ORDER', 'SORT_ORDER',
                         'SETTINGS_TEXT', 'SETTINGS_VISIBLE_I18N', 'SETTINGS_VISIBLE_KEYS',
                         'SETTINGS_NAME_COLOR_TEXT', 'SETTINGS_NAME_COLOR_KEYS'))
        body = [node for node in tree.body if
                (isinstance(node, ast.FunctionDef) and node.name in functions) or
                (isinstance(node, ast.Assign) and any(
                    isinstance(t, ast.Name) and t.id in constants for t in node.targets))]
        self.saved = []
        self.ns = {
            'MOD_VERSION': 'test', 'LAST_DATA_SUMMARY': None,
            'STATE_JSON_CACHE': 'stale', 'SORT_JSON_CACHE': 'stale',
            'RUNTIME_STATE': {}, 'ACTIVE_FILTERS': set(), 'MODELS': [],
            'getClientLanguage': lambda: 'en',
            '_save_config': lambda: self.saved.append(copy.deepcopy(self.ns['CONFIG'])),
            '_save_runtime': lambda: None, '_set_sorting': lambda *args: None,
            '_set_carousel_rows': lambda *args: None,
            '_refresh_native_vehicle_model': lambda: None,
            '_sort_mode': lambda: 'default', '_sort_descending': lambda: True,
            '_carousel_rows': lambda: 2, '_carousel_auto': lambda: False,
            'LOGGER': type('Logger', (), {'info': lambda *args: None,
                                         'exception': lambda *args: self.fail(str(args))})(),
        }
        exec(compile(ast.Module(body=body), SOURCE_PATH, 'exec'), self.ns)
        self.ns['CONFIG'] = copy.deepcopy(self.ns['DEFAULT_CONFIG'])
        self.vehicles = [vehicle(1, premium=True), vehicle(2, premium=True, reward=True),
                         vehicle(3, collectible=True), vehicle(4), vehicle(5, elite=True)]

    def test_defaults_match_shipped_config_and_are_opt_in(self):
        path = os.path.join(os.path.dirname(SOURCE_PATH), '..', '..', 'config', 'default.json')
        with open(path, 'rb') as source:
            self.assertEqual(self.ns['DEFAULT_CONFIG'], json.load(source))
        self.assertEqual({}, self.ns['_build_name_colors'](self.vehicles))

    def test_categories_and_overlapping_tags(self):
        colors = self.ns['CONFIG']['nameColors']
        for category in colors:
            colors[category]['enabled'] = True
        result = self.ns['_build_name_colors'](self.vehicles)
        self.assertEqual({'1': '#FFD700', '2': '#C58CFF', '3': '#7FC8FF',
                          '4': '#FFFFFF', '5': '#FFFFFF'}, result)
        self.assertEqual('reward', self.ns['_vehicle_name_color_category'](
            vehicle(6, premium=True, reward=True, collectible=True)))
        self.assertEqual('collectible', self.ns['_vehicle_name_color_category'](
            vehicle(7, premium=True, collectible=True)))
        colors['reward']['enabled'] = False
        self.assertNotIn('2', self.ns['_build_name_colors'](self.vehicles))
        self.ns['CONFIG']['enabled'] = False
        self.assertEqual({}, self.ns['_build_name_colors'](self.vehicles))

    def test_native_picker_hex_values_and_invalid_input(self):
        normalize = self.ns['_normalize_name_color']
        for value, expected in [('0', '#000000'), ('abc', '#000ABC'),
                                ('#123abc', '#123ABC'), (' 00ff01 ', '#00FF01')]:
            self.assertEqual(expected, normalize(value, '#FFFFFF'))
        for value in (None, 0, '', '#', '##ffffff', 'red', '1234567', '12345678',
                      '12 3456', 'ffffff;opacity:0', {}, []):
            self.assertEqual('#ABCDEF', normalize(value, '#ABCDEF'))

    def test_invalid_config_uses_safe_defaults(self):
        self.ns['CONFIG']['nameColors'] = {'premium': None, 'reward': {
            'enabled': True, 'color': '<invalid>'}}
        self.assertEqual({'2': '#C58CFF'}, self.ns['_build_name_colors'](self.vehicles))
        self.ns['CONFIG']['nameColors'] = None
        self.assertEqual({}, self.ns['_build_name_colors'](self.vehicles))

    def test_migration_preserves_existing_config_and_custom_colors(self):
        original = {'schemaVersion': 7, 'enabled': False,
                    'filters': {'enabled': ['all', 'non_elite']},
                    'sorting': {'options': ['lastPlayed'], 'default': 'lastPlayed'},
                    'cardStats': {'enabled': False, 'minimumBattles': 37},
                    'actionCards': {'hideBuyTank': True},
                    'nameColors': {'reward': {'enabled': True, 'color': '#102030'}}}
        merged = self.ns['_deep_merge'](self.ns['DEFAULT_CONFIG'],
                                        self.ns['_migrate_config'](copy.deepcopy(original)))
        self.assertEqual(8, merged['schemaVersion'])
        for key in ('enabled', 'filters', 'sorting', 'cardStats', 'actionCards', 'nameColors'):
            if isinstance(original[key], dict):
                for nested_key, value in original[key].items():
                    self.assertEqual(value, merged[key][nested_key])
            else:
                self.assertEqual(original[key], merged[key])
        self.assertFalse(merged['nameColors']['premium']['enabled'])
        self.assertEqual(merged, self.ns['_deep_merge'](self.ns['DEFAULT_CONFIG'],
                                                      self.ns['_migrate_config'](copy.deepcopy(merged))))

    def test_settings_save_normalizes_colors_and_refreshes_cached_state(self):
        current = self.ns['CONFIG']['nameColors']
        current['reward'] = {'enabled': True, 'color': '#123456'}
        self.ns['_on_settings_changed']('unrelated', {'nameColor_reward': 'ffffff'})
        self.assertEqual([], self.saved)
        self.ns['_on_settings_changed']('com.rcooler.hangar_carousel_plus', {
            'nameColor_premiumEnabled': True, 'nameColor_premium': 'f',
            'nameColor_reward': 'invalid', 'nameColor_collectible': '00ff00',
            'minimumBattles': 37, 'cardStatsEnabled': False, 'hideBuyTank': True})
        saved = self.saved[-1]
        self.assertEqual({'enabled': True, 'color': '#00000F'}, saved['nameColors']['premium'])
        self.assertEqual({'enabled': True, 'color': '#123456'}, saved['nameColors']['reward'])
        self.assertEqual({'enabled': False, 'color': '#00FF00'}, saved['nameColors']['collectible'])
        self.assertEqual(37, saved['cardStats']['minimumBattles'])
        self.assertFalse(saved['cardStats']['enabled'])
        self.assertTrue(saved['actionCards']['hideBuyTank'])
        self.assertIsNone(self.ns['STATE_JSON_CACHE'])
        self.assertIsNone(self.ns['SORT_JSON_CACHE'])

    def test_color_only_settings_update_preserves_other_settings(self):
        config = self.ns['CONFIG']
        config['cardStats'].update(enabled=False, minimumBattles=37)
        config['sorting'].update(enabled=False, descending=False, default='lastPlayed')
        config['actionCards']['hideBuyTank'] = True
        self.ns['_sort_mode'] = lambda: 'lastPlayed'
        self.ns['_sort_descending'] = lambda: False
        rows = []
        self.ns['_carousel_rows'] = lambda: 3
        self.ns['_set_carousel_rows'] = rows.append
        before = copy.deepcopy(config)
        self.ns['_on_settings_changed']('com.rcooler.hangar_carousel_plus', {
            'nameColor_premiumEnabled': True, 'nameColor_premium': 'abcdef'})
        for key in ('enabled', 'filters', 'cardStats', 'sorting', 'actionCards'):
            self.assertEqual(before[key], self.saved[-1][key])
        self.assertEqual([3], rows)

    def test_payload_colors_work_without_stats_or_battles(self):
        self.ns['CONFIG']['cardStats']['enabled'] = False
        self.ns['CONFIG']['nameColors']['researchable']['enabled'] = True
        self.ns['_inventory_vehicles'] = lambda: dict((v.intCD, v) for v in self.vehicles)
        self.ns['_vehicle_data_map'] = lambda vehicles: dict(
            (v.intCD, {'matches': {}, 'stats': {'battles': 0}}) for v in self.vehicles)
        payload = self.ns['_build_payload']()
        self.assertEqual({}, payload['stats'])
        self.assertEqual({'4': '#FFFFFF', '5': '#FFFFFF'}, payload['nameColors'])

    def test_settings_labels_cover_every_supported_language(self):
        supported = set(self.ns['SETTINGS_VISIBLE_I18N']) | set(self.ns['SETTINGS_TEXT'])
        self.assertEqual(supported, set(self.ns['SETTINGS_NAME_COLOR_TEXT']))
        for language, values in self.ns['SETTINGS_NAME_COLOR_TEXT'].items():
            self.assertEqual(6, len(values), language)
            self.ns['getClientLanguage'] = lambda: language
            labels = self.ns['_settings_labels']()
            self.assertEqual(values, tuple(labels[key] for key in self.ns['SETTINGS_NAME_COLOR_KEYS']))
        self.ns['getClientLanguage'] = lambda: 'unknown'
        self.assertEqual('Vehicle name colors', self.ns['_settings_labels']()['nameColors'])


if __name__ == '__main__':
    SOURCE_PATH = sys.argv.pop(1)
    unittest.main()
