const rbac_lib = require('../lib/rbac_lib');
const db_opt = require('../db_opt');
const trade_lib = require('../lib/trade_lib');
const api_param_result_define = require('../api_param_result_define');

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
    balance: { type: Number, mean: '合同余额', example: 1000 },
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

const settlement_contract_resp = {
    id: { type: Number, mean: '合同ID', example: 1 },
    balance: { type: Number, mean: '合同余额', example: 1000 },
    stuff: {
        type: Object, mean: '物料信息', explain: {
            id: { type: Number, mean: '物料ID', example: 1 },
            name: { type: String, mean: '物料名称', example: '物料A' },
        }
    }
};

const settlement_resp = {
    company: {
        type: Object, mean: '往来公司', explain: {
            id: { type: Number, mean: '公司ID', example: 1 },
            name: { type: String, mean: '公司名称', example: '公司A' },
        }
    },
    is_buy: { type: Boolean, mean: '是否采购', example: true },
    order_count: { type: Number, mean: '待结算订单数', example: 2 },
    order_amount: { type: Number, mean: '待结算订单金额', example: 6000 },
    expected_amount: { type: Number, mean: '未结算且未取消订单的期望金额合计', example: 9000 },
    balance: { type: Number, mean: '当前余额合计', example: 1000 },
    contracts: { type: Array, mean: '合同余额明细', explain: settlement_contract_resp },
};

const trade_order_group_resp = {
    id: { type: Number, mean: '采销组合ID', example: 1 },
    name: { type: String, mean: '采销组合名称', example: '煤炭采销组合' },
    order_count: { type: Number, mean: '订单总数', example: 2 },
    running_order_count: { type: Number, mean: '进行中订单数', example: 1 },
    unsettled_order_count: { type: Number, mean: '已完成未结算订单数', example: 1 },
    all_settled: { type: Boolean, mean: '组内有效订单是否均已结算', example: false },
    profit: { type: Number, mean: '组合利润，销售收入减采购支出', example: 1000 },
    createdAt: { type: String, mean: '创建时间', example: '2026-01-01 12:00:00' },
};

const balance_history_resp = {
    id: { type: Number, mean: '历史节点ID', example: 1 },
    timestamp: { type: String, mean: '操作时间', example: '2026-01-01 12:00:00' },
    operator: { type: String, mean: '操作人', example: '张三' },
    balance_before: { type: Number, mean: '变化前余额', example: 1000 },
    amount: { type: Number, mean: '变化量', example: -100 },
    balance_after: { type: Number, mean: '变化后余额', example: 900 },
    reason: { type: String, mean: '变化理由', example: '订单结算' },
    contract: { type: Object, mean: '合同信息', explain: settlement_contract_resp },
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
        add_company: {
            name: '添加交易公司',
            description: '按名称添加交易公司，同名公司已存在时直接返回该公司',
            is_write: true,
            is_get_api: false,
            params: {
                name: { type: String, have_to: true, mean: '公司名称', example: '公司A' },
            },
            result: {
                id: { type: Number, mean: '公司ID', example: 1 },
                name: { type: String, mean: '公司名称', example: '公司A' },
            },
            func: async function (body) {
                const name = body.name.trim();
                if (!name) {
                    throw { err_msg: '公司名称不能为空' };
                }
                return await rbac_lib.add_company(name);
            },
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
        settlement_search: {
            name: '查询贸易结算汇总',
            description: '按往来公司和合同类型汇总待结算订单、期望应付金额及当前余额',
            is_write: false,
            is_get_api: true,
            params: {
                company_id: { type: Number, have_to: false, mean: '往来公司ID', example: 1 },
                is_buy: { type: Boolean, have_to: false, mean: '是否采购', example: true },
            },
            result: {
                settlements: { type: Array, mean: '结算汇总列表', explain: settlement_resp },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.settlement_search(body, company);
            },
        },
        settlement_orders: {
            name: '查询待结算贸易订单',
            description: '查询指定往来公司和合同类型下已完成、装载量不为0且未结算的订单',
            is_write: false,
            is_get_api: true,
            params: {
                company_id: { type: Number, have_to: true, mean: '往来公司ID', example: 1 },
                is_buy: { type: Boolean, have_to: true, mean: '是否采购', example: true },
            },
            result: {
                orders: { type: Array, mean: '待结算订单列表', explain: api_param_result_define.trade_order_detail },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.settlement_orders(body, company);
            },
        },
        settle_orders: {
            name: '一键结算贸易订单',
            description: '结算指定往来公司和合同类型下的全部待结算订单并更新对应合同余额',
            is_write: true,
            is_get_api: false,
            params: {
                company_id: { type: Number, have_to: true, mean: '往来公司ID', example: 1 },
                is_buy: { type: Boolean, have_to: true, mean: '是否采购', example: true },
            },
            result: {
                result: { type: Boolean, mean: '操作结果', example: true },
                order_count: { type: Number, mean: '本次结算订单数', example: 2 },
                amount: { type: Number, mean: '本次结算总金额', example: 6000 },
                balance: { type: Number, mean: '结算后余额合计', example: 1000 },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                return await trade_lib.settle_orders(body.company_id, body.is_buy, user.name, company);
            },
        },
        charge_balance: {
            name: '贸易预收预付',
            description: '采购合同登记预付并增加余额，销售合同登记预收并减少余额',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                amount: { type: Number, have_to: true, mean: '金额', example: 1000 },
                reason: { type: String, have_to: true, mean: '理由', example: '银行转账' },
            },
            result: {
                result: { type: Boolean, mean: '操作结果', example: true },
                balance: { type: Number, mean: '调整后合同余额', example: 2000 },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                return await trade_lib.charge_balance(body.contract_id, body.amount, body.reason, user.name, company);
            },
        },
        balance_history: {
            name: '查询贸易余额历史',
            description: '查询指定往来公司和合同类型下所有合同的余额变化节点',
            is_write: false,
            is_get_api: true,
            params: {
                company_id: { type: Number, have_to: true, mean: '往来公司ID', example: 1 },
                is_buy: { type: Boolean, have_to: true, mean: '是否采购', example: true },
            },
            result: {
                histories: { type: Array, mean: '余额历史节点', explain: balance_history_resp },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.balance_history(body, company);
            },
        },
        trade_order_group_create: {
            name: '新增采销组合',
            description: '为本公司创建采销组合，贸易订单创建时必须归属一个组合',
            is_write: true,
            is_get_api: false,
            params: {
                name: { type: String, have_to: true, mean: '采销组合名称', example: '煤炭采销组合' },
            },
            result: api_param_result_define.trade_order_group_info,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.trade_order_group_create(body.name, company);
            },
        },
        trade_order_group_delete: {
            name: '删除采销组合',
            description: '删除本公司的采销组合，已有订单仍保留原组合信息',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '采销组合ID', example: 1 },
            },
            result: common_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                await trade_lib.trade_order_group_delete(body.id, company);
                return { result: true };
            },
        },
        trade_order_group_search: {
            name: '查询采销组合',
            description: '查询本公司的采销组合、订单结算进度和组合利润',
            is_write: false,
            is_get_api: true,
            params: {
                name: { type: String, have_to: false, mean: '采销组合名称', example: '煤炭' },
            },
            result: {
                groups: { type: Array, mean: '采销组合列表', explain: trade_order_group_resp },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.trade_order_group_search(body, company);
            },
        },
        trade_order_link_contracts: {
            name: '查询可关联采购合同',
            description: '查询买方为本公司、卖方为贸易合同交易公司的真实合同及合同物料',
            is_write: false,
            is_get_api: false,
            params: {
                trade_contract_id: { type: Number, have_to: true, mean: '贸易合同ID', example: 1 },
            },
            result: {
                contracts: {
                    type: Array,
                    mean: '可关联采购合同',
                    explain: {
                        id: { type: Number, mean: '采购合同ID', example: 1 },
                        number: { type: String, mean: '合同号', example: 'HT-001' },
                        begin_time: { type: String, mean: '开始时间', example: '2026-01-01' },
                        end_time: { type: String, mean: '结束时间', example: '2026-12-31' },
                        stuff: {
                            type: Array,
                            mean: '合同物料',
                            explain: {
                                id: { type: Number, mean: '物料ID', example: 1 },
                                name: { type: String, mean: '物料名称', example: '煤炭' },
                            },
                        },
                    },
                },
            },
            func: async function (body, token) {
                const company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.trade_order_link_contracts(body.trade_contract_id, company);
            },
        },
        trade_order_link: {
            name: '关联采购计划',
            description: '为本公司进行中的贸易订单创建并关联工厂采购计划',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '贸易订单ID', example: 1 },
                link_contract_id: { type: Number, have_to: true, mean: '采购合同ID', example: 1 },
                link_stuff_id: { type: Number, have_to: true, mean: '采购物料ID', example: 1 },
                link_plan_time: { type: String, have_to: true, mean: '计划日期', example: '2026-01-01' },
                use_for: { type: String, have_to: true, mean: '用途', example: '气化' },
                drop_address: { type: String, have_to: true, mean: '卸货地址', example: '浙江省-杭州市-西湖区' },
                comment: { type: String, have_to: false, mean: '备注', example: '备注' },
            },
            result: api_param_result_define.trade_order_detail,
            func: async function (body, token) {
                const company = await rbac_lib.get_company_by_token(token);
                const user = await rbac_lib.get_user_by_token(token);
                return await trade_lib.trade_order_link(body.id, body, user.name, company, user);
            },
        },
        trade_order_plan: {
            name: '查看贸易订单关联计划',
            description: '查看本公司贸易订单关联的采购计划详情',
            is_write: false,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '贸易订单ID', example: 1 },
            },
            result: {
                plan: { type: Object, mean: '采购计划详情', explain: api_param_result_define.plan_detail_define },
            },
            func: async function (body, token) {
                const company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.trade_order_plan(body.id, company);
            },
        },
        trade_order_create: {
            name: '创建贸易订单',
            description: '基于采销组合、合同、车辆和司机创建贸易订单',
            is_write: true,
            is_get_api: false,
            params: {
                group_id: { type: Number, have_to: true, mean: '采销组合ID', example: 1 },
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                main_vehicle_id: { type: Number, have_to: true, mean: '主车ID', example: 1 },
                behind_vehicle_id: { type: Number, have_to: true, mean: '挂车ID', example: 2 },
                driver_id: { type: Number, have_to: true, mean: '司机ID', example: 1 },
                unit_price: { type: Number, have_to: true, mean: '单价', example: 100 },
            },
            result: api_param_result_define.trade_order_detail,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                return await trade_lib.trade_order_create(body, user.name, company);
            },
        },
        trade_order_change_price: {
            name: '贸易订单调价',
            description: '调整本公司指定未结算贸易订单的单价并记录历史节点',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '订单ID', example: 1 },
                unit_price: { type: Number, have_to: true, mean: '新单价', example: 120 },
                comment: { type: String, have_to: true, mean: '调价原因', example: '协商调价' },
            },
            result: common_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                await trade_lib.trade_order_change_price(body.id, body.unit_price, body.comment, user.name, company);
                return { result: true };
            },
        },
        trade_order_cancel: {
            name: '取消贸易订单',
            description: '取消进行中的贸易订单',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '订单ID', example: 1 },
            },
            result: common_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                await trade_lib.trade_order_cancel(body.id, user.name, company);
                return { result: true };
            },
        },
        trade_order_finish: {
            name: '完成贸易订单',
            description: '由公司用户上传图片附件并指定经纬度，完成进行中的贸易订单',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '订单ID', example: 1 },
                count: { type: Number, have_to: true, mean: '装载量', example: 30 },
                attachment: { type: String, have_to: true, mean: '图片附件', example: '/uploads/order.jpg' },
                lat: { type: Number, have_to: true, mean: '纬度', example: 39.9042 },
                lon: { type: Number, have_to: true, mean: '经度', example: 116.4074 },
            },
            result: common_resp,
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                await trade_lib.trade_order_finish(body.id, body.count, user.name, company, body);
                return { result: true };
            },
        },
        trade_order_history: {
            name: '获取贸易订单历史节点',
            description: '按时间顺序查询本公司指定贸易订单的历史节点',
            is_write: false,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '订单ID', example: 1 },
            },
            result: {
                history_nodes: { type: Array, mean: '历史节点列表', explain: api_param_result_define.trade_history_node },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.trade_order_history(body.id, company);
            },
        },
        trade_order_search: {
            name: '查询贸易订单',
            description: '查询本公司的贸易订单，支持采销组合、车牌号和合同过滤',
            is_write: false,
            is_get_api: true,
            params: {
                plate: { type: String, have_to: false, mean: '主车或挂车车牌号', example: '京A12345' },
                group_id: { type: Number, have_to: false, mean: '采销组合ID', example: 1 },
                contract_id: { type: Number, have_to: false, mean: '合同ID', example: 1 },
                running: { type: Boolean, have_to: false, mean: '是否进行中', example: true },
            },
            result: {
                orders: { type: Array, mean: '贸易订单列表', explain: api_param_result_define.trade_order_detail },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return await trade_lib.trade_order_search(body, company);
            },
        },
    },
};
