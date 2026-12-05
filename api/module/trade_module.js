const rbac_lib = require('../lib/rbac_lib');
const db_opt = require('../db_opt');
const trade_lib = require('../lib/trade_lib');

const common_resp = {
    result: { type: Boolean, mean: '操作结果', example: true }
};

const stuff_resp = {
    id: { type: Number, mean: '物料ID', example: 1 },
    name: { type: String, mean: '物料名称', example: '物料A' },
    expect_load: { type: Number, mean: '预期装载量', example: 30 }
};

module.exports = {
    name: 'trade',
    description: '贸易模块',
    methods: {
        get_stuff: {
            name: '获取物料',
            description: '获取物料接口',
            is_write: false,
            is_get_api: true,
            params: {},
            result: {
                stuff: {
                    type: Array,
                    mean: '物料列表',
                    explain: stuff_resp,
                },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let ret = await trade_lib.get_stuff(company, body.pageNo);
                return {
                    stuff:ret.rows,
                    total: ret.count
                }
            }
        },
        add_stuff: {
            name: '添加物料',
            description: '添加物料接口',
            is_write: true,
            is_get_api: false,
            params: {
                name: { type: String, have_to: true, mean: '物料名称', example: '物料A' },
                expect_load: { type: Number, have_to: false, mean: '预期装载量', example: 30 },
            },
            result: stuff_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.add_stuff(body.name, company, body.expect_load);
            },
        },
        delete_stuff: {
            name: '删除物料',
            description: '删除物料接口',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '物料ID', example: 1 },
            },
            result: common_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let stuff = await company.getTrade_stuffs({ where: { id: body.id } });
                if (stuff.length != 1) {
                    throw { err_msg: '物料不存在' };
                }
                await trade_lib.delete_stuff(body.id);
                return { result: true };
            },
        },
        update_stuff: {
            name: '更新物料',
            description: '更新物料接口',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '物料ID', example: 1 },
                name: { type: String, have_to: true, mean: '物料名称', example: '物料A' },
                expect_load: { type: Number, have_to: false, mean: '预期装载量', example: 30 },
            },
            result: common_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let stuff = await company.getTrade_stuffs({ where: { id: body.id } });
                if (stuff.length != 1) {
                    throw { err_msg: '物料不存在' };
                }
                await trade_lib.update_stuff(body.id, body.name, body.expect_load);
                return { result: true };
            },
        }
    },
};
