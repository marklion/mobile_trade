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

const contract_resp = {
    id: { type: Number, mean: '合同ID', example: 1 },
    is_buy: { type: Boolean, mean: '是否为买入合同', example: true },
    begin_date: { type: String, mean: '开始日期', example: '2024-01-01' },
    end_date: { type: String, mean: '结束日期', example: '2024-12-31' },
    is_enable: { type: Boolean, mean: '是否启用', example: true },
    company: {
        type: Object, mean: '公司信息', explain: {
            id: { type: Number, mean: '公司ID', example: 1 },
            name: { type: String, mean: '公司名称', example: '公司A' }
        }
    },
    stuff: {
        type: Object, mean: '物料信息', explain: {
            id: { type: Number, mean: '物料ID', example: 1 },
            name: { type: String, mean: '物料名称', example: '物料A' },
        }
    }
}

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
                    stuff: ret.rows,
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
        },
        search_contract: {
            name: '搜索合同',
            description: '搜索合同接口',
            is_write: false,
            is_get_api: true,
            params: {
                is_buy: { type: Boolean, have_to: false, mean: '是否为买入合同', example: true },
                stuffId: { type: Number, have_to: false, mean: '物料ID', example: 1 },
                companyId: { type: Number, have_to: false, mean: '公司ID', example: 1 },
            },
            result: {
                contracts: { type: Array, mean: '合同列表', explain: contract_resp },
            },
            func: async function (body, token) {
                let self_company = await rbac_lib.get_company_by_token(token);
                let all_stuffs = await self_company.getTrade_stuffs();
                return await trade_lib.search_contract(body, all_stuffs);
            }
        },
        add_contract: {
            name: '添加合同',
            description: '添加合同接口',
            is_write: true,
            is_get_api: false,
            params: {
                stuff_id: { type: Number, have_to: true, mean: '物料ID', example: 1 },
                company_id: { type: Number, have_to: true, mean: '公司ID', example: 1 },
                is_buy: { type: Boolean, have_to: true, mean: '是否为买入合同', example: true },
                begin_date: { type: String, have_to: true, mean: '开始日期', example: '2024-01-01' },
                end_date: { type: String, have_to: true, mean: '结束日期', example: '2024-12-31' },
                is_enable: { type: Boolean, have_to: true, mean: '是否启用', example: true },
            },
            result: common_resp,
            func: async function (body, token) {
                let self_company = await rbac_lib.get_company_by_token(token);
                let stuff = await self_company.getTrade_stuffs({ where: { id: body.stuff_id } });
                if (stuff.length != 1) {
                    throw { err_msg: '物料不存在' };
                }
                let dest_company = await rbac_lib.get_company_by_id(body.company_id);
                if (!dest_company) {
                    throw { err_msg: '公司不存在' };
                }
                await trade_lib.add_contract(body, stuff[0], dest_company);
                return { result: true };
            }
        },
        del_contract: {
            name: '删除合同',
            description: '删除合同接口',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
            },
            result: common_resp,
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let self_company = await rbac_lib.get_company_by_token(token);
                let contract = await sq.models.trade_contract.findByPk(body.id);
                if (!contract) {
                    throw { err_msg: '合同不存在' };
                }
                let stuff = await sq.models.trade_stuff.findByPk(contract.tradeStuffId);
                if (!stuff || stuff.companyId !== self_company.id) {
                    throw { err_msg: '无权限删除该合同' };
                }
                await trade_lib.del_contract(body.id);
                return { result: true };
            }
        },
        update_contract: {
            name: '更新合同',
            description: '更新合同接口',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                stuff_id: { type: Number, have_to: true, mean: '物料ID', example: 1 },
                company_id: { type: Number, have_to: true, mean: '公司ID', example: 1 },
                is_buy: { type: Boolean, have_to: true, mean: '是否为买入合同', example: true },
                begin_date: { type: String, have_to: true, mean: '开始日期', example: '2024-01-01' },
                end_date: { type: String, have_to: true, mean: '结束日期', example: '2024-12-31' },
                is_enable: { type: Boolean, have_to: true, mean: '是否启用', example: true },
            },
            result: common_resp,
            func: async function (body, token) {
                let self_company = await rbac_lib.get_company_by_token(token);
                let sq = db_opt.get_sq();
                let contract = await sq.models.trade_contract.findByPk(body.id);
                if (!contract) {
                    throw { err_msg: '合同不存在' };
                }
                let stuff = await sq.models.trade_stuff.findByPk(contract.tradeStuffId);
                if (!stuff || stuff.companyId !== self_company.id) {
                    throw { err_msg: '无权限更新该合同' };
                }
                let new_stuff = await self_company.getTrade_stuffs({ where: { id: body.stuff_id } });
                if (new_stuff.length != 1) {
                    throw { err_msg: '物料不存在' };
                }
                let dest_company = await rbac_lib.get_company_by_id(body.company_id);
                if (!dest_company) {
                    throw { err_msg: '公司不存在' };
                }
                await trade_lib.update_contract(body.id, body);
                return { result: true };
            }
        },
    },
};
