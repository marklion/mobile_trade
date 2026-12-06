*** Settings ***
Resource  ../api_base.resource
Resource  ../database.resource
Resource  ../rbac/rbac_curd.resource

*** Variables ***
${trade_admin_token}
${trade_other_admin_token}
&{trade_company}
&{trade_other_company}

*** Keywords ***
Prepare Trade Test Environment
    Trade Contract Reset
    RBAC reset
    Company Reset
    ${trade_company}  Create One Company  trade_company_a
    ${trade_other_company}  Create One Company  trade_company_b
    ${trade_admin_token}  Login As Admin Of Company  ${trade_company}[id]  19912000001  trade_admin_a
    ${trade_other_admin_token}  Login As Admin Of Company  ${trade_other_company}[id]  19912000002  trade_admin_b
    Add Module To Company  ${trade_company}[id]  trade
    Add Module To Company  ${trade_other_company}[id]  trade
    Add Module To User  ${trade_admin_token}  19912000001  trade
    Add Module To User  ${trade_other_admin_token}  19912000002  trade
    Set Suite Variable  ${trade_company}
    Set Suite Variable  ${trade_other_company}
    Set Suite Variable  ${trade_admin_token}
    Set Suite Variable  ${trade_other_admin_token}

Clean Up Trade Test Environment
    Trade Contract Reset
    RBAC reset
    Company Reset

Trade Contract Reset
    Trade Order Reset
    Clear Table  trade_contract
    Trade Stuff Reset

Trade Order Reset
    DB Connect
    Execute Sql String  delete from trade_history_node where tradeOrderId is not null
    Execute Sql String  delete from trade_cash_node
    Disconnect From All Databases
    Clear Table  trade_order
    Clear Table  trade_order_group

Trade Stuff Reset
    Clear Table  trade_stuff

Add Trade Stuff
    [Arguments]  ${name}  ${token}=${trade_admin_token}  ${exception}=${False}  ${expect_load}=${None}
    ${req}  Create Dictionary  name=${name}
    IF  ${expect_load} != ${None}
        Set To Dictionary  ${req}  expect_load=${expect_load}
    END
    ${resp}  Req to Server  /trade/add_stuff  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Get Trade Stuff
    [Arguments]  ${token}=${trade_admin_token}  ${page}=${-1}
    ${resp}  Req Get to Server  /trade/get_stuff  ${token}  stuff  ${page}
    RETURN  ${resp}

Update Trade Stuff
    [Arguments]  ${id}  ${name}  ${token}=${trade_admin_token}  ${exception}=${False}  ${expect_load}=${None}
    ${req}  Create Dictionary  id=${id}  name=${name}
    IF  ${expect_load} != ${None}
        Set To Dictionary  ${req}  expect_load=${expect_load}
    END
    ${resp}  Req to Server  /trade/update_stuff  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Delete Trade Stuff
    [Arguments]  ${id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}
    ${resp}  Req to Server  /trade/delete_stuff  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Add Trade Company
    [Arguments]  ${name}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  name=${name}
    ${resp}  Req to Server  /trade/add_company  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Add Trade Contract
    [Arguments]  ${stuff_id}  ${company_id}  ${is_buy}=${True}  ${begin_date}=2026-01-01  ${end_date}=2026-12-31  ${is_enable}=${True}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  stuff_id=${stuff_id}  company_id=${company_id}  is_buy=${is_buy}  begin_date=${begin_date}  end_date=${end_date}  is_enable=${is_enable}
    ${resp}  Req to Server  /trade/add_contract  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Search Trade Contract
    [Arguments]  ${token}=${trade_admin_token}  ${page}=${-1}  &{filters}
    ${resp}  Req Get to Server  /trade/search_contract  ${token}  contracts  ${page}  &{filters}
    RETURN  ${resp}

Update Trade Contract
    [Arguments]  ${id}  ${stuff_id}  ${company_id}  ${is_buy}=${True}  ${begin_date}=2026-01-01  ${end_date}=2026-12-31  ${is_enable}=${True}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}  stuff_id=${stuff_id}  company_id=${company_id}  is_buy=${is_buy}  begin_date=${begin_date}  end_date=${end_date}  is_enable=${is_enable}
    ${resp}  Req to Server  /trade/update_contract  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Delete Trade Contract
    [Arguments]  ${id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}
    ${resp}  Req to Server  /trade/del_contract  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Add Trade Order Group
    [Arguments]  ${name}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  name=${name}
    ${resp}  Req to Server  /trade/trade_order_group_create  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Delete Trade Order Group
    [Arguments]  ${id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}
    ${resp}  Req to Server  /trade/trade_order_group_delete  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Search Trade Order Group
    [Arguments]  ${token}=${trade_admin_token}  ${page}=${-1}  &{filters}
    ${resp}  Req Get to Server  /trade/trade_order_group_search  ${token}  groups  ${page}  &{filters}
    RETURN  ${resp}

Create Trade Order
    [Arguments]  ${contract_id}  ${main_vehicle_id}  ${behind_vehicle_id}  ${driver_id}  ${unit_price}=${100}  ${token}=${trade_admin_token}  ${exception}=${False}  ${group_id}=${None}
    IF  ${group_id} == ${None}
        ${group}  Add Trade Order Group  默认采销组合  ${token}
        ${group_id}  Set Variable  ${group}[id]
    END
    ${req}  Create Dictionary  group_id=${group_id}  contract_id=${contract_id}  main_vehicle_id=${main_vehicle_id}  behind_vehicle_id=${behind_vehicle_id}  driver_id=${driver_id}  unit_price=${unit_price}
    ${resp}  Req to Server  /trade/trade_order_create  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Search Trade Order
    [Arguments]  ${token}=${trade_admin_token}  ${page}=${-1}  &{filters}
    ${resp}  Req Get to Server  /trade/trade_order_search  ${token}  orders  ${page}  &{filters}
    RETURN  ${resp}

Get Trade Order Link Contracts
    [Arguments]  ${trade_contract_id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  trade_contract_id=${trade_contract_id}
    ${resp}  Req to Server  /trade/trade_order_link_contracts  ${token}  ${req}  exception=${exception}
    IF  ${exception}
        RETURN  ${resp}
    END
    RETURN  ${resp}[contracts]

Get Trade Order Linked Plan
    [Arguments]  ${trade_order_id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${trade_order_id}
    ${resp}  Req to Server  /trade/trade_order_plan  ${token}  ${req}  exception=${exception}
    IF  ${exception}
        RETURN  ${resp}
    END
    RETURN  ${resp}[plan]

Change Trade Order Price
    [Arguments]  ${id}  ${unit_price}  ${token}=${trade_admin_token}  ${exception}=${False}  ${comment}=${None}
    ${req}  Create Dictionary  id=${id}  unit_price=${unit_price}
    IF  ${comment} != ${None}
        Set To Dictionary  ${req}  comment=${comment}
    END
    ${resp}  Req to Server  /trade/trade_order_change_price  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Cancel Trade Order
    [Arguments]  ${id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}
    ${resp}  Req to Server  /trade/trade_order_cancel  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Finish Trade Order
    [Arguments]  ${id}  ${count}  ${token}=${trade_admin_token}  ${exception}=${False}  &{finish_info}
    ${req}  Create Dictionary  id=${id}  count=${count}  attachment=/uploads/trade_order.jpg  lat=${39.9042}  lon=${116.4074}  &{finish_info}
    ${resp}  Req to Server  /trade/trade_order_finish  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Get Trade Order History
    [Arguments]  ${id}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  id=${id}
    ${resp}  Req to Server  /trade/trade_order_history  ${token}  ${req}  exception=${exception}
    IF  ${exception}
        RETURN  ${resp}
    END
    RETURN  ${resp}[history_nodes]

Driver Search Trade Order
    [Arguments]  ${open_id}  &{filters}
    ${req}  Create Dictionary  open_id=${open_id}  &{filters}
    ${resp}  Req Get to Server  /global/driver_get_trade_order  none  orders  -1  &{req}
    RETURN  ${resp}

Driver Finish Trade Order
    [Arguments]  ${open_id}  ${trade_order_id}  ${count}  ${exception}=${False}  &{finish_info}
    ${req}  Create Dictionary  open_id=${open_id}  trade_order_id=${trade_order_id}  count=${count}  attachment=/uploads/driver_trade_order.jpg  lat=${31.2304}  lon=${121.4737}  &{finish_info}
    ${resp}  Req to Server  /global/driver_finish_trade_order  none  ${req}  exception=${exception}
    RETURN  ${resp}

Search Trade Settlement
    [Arguments]  ${token}=${trade_admin_token}  ${page}=${-1}  &{filters}
    ${resp}  Req Get to Server  /trade/settlement_search  ${token}  settlements  ${page}  &{filters}
    RETURN  ${resp}

Get Unsettled Trade Orders
    [Arguments]  ${company_id}  ${is_buy}  ${token}=${trade_admin_token}  ${page}=${-1}
    ${resp}  Req Get to Server  /trade/settlement_orders  ${token}  orders  ${page}  company_id=${company_id}  is_buy=${is_buy}
    RETURN  ${resp}

Settle Trade Orders
    [Arguments]  ${company_id}  ${is_buy}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  company_id=${company_id}  is_buy=${is_buy}
    ${resp}  Req to Server  /trade/settle_orders  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Charge Trade Balance
    [Arguments]  ${contract_id}  ${amount}  ${reason}  ${token}=${trade_admin_token}  ${exception}=${False}
    ${req}  Create Dictionary  contract_id=${contract_id}  amount=${amount}  reason=${reason}
    ${resp}  Req to Server  /trade/charge_balance  ${token}  ${req}  exception=${exception}
    RETURN  ${resp}

Get Trade Balance History
    [Arguments]  ${company_id}  ${is_buy}  ${token}=${trade_admin_token}  ${page}=${-1}
    ${resp}  Req Get to Server  /trade/balance_history  ${token}  histories  ${page}  company_id=${company_id}  is_buy=${is_buy}
    RETURN  ${resp}
